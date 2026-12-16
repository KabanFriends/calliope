import { dlopen, FFIType, type Pointer, toArrayBuffer } from "bun:ffi";
import { readdirSync } from "node:fs";
import { z } from "zod";
import { cstr, OutPointer, pointer, takeString } from "../../native/ffi.ts";

export type AccelerationMode = "auto" | "cpu" | "gpu";
const ACCELERATION: Record<AccelerationMode, bigint> = { auto: 0n, cpu: 1n, gpu: 2n };
const LOAD_MODEL_SKIP_EXISTING = 2;
/** CORE's AudioQuery output rate. Other values are deprecated; resample downstream instead. */
export const VOICEVOX_SAMPLE_RATE = 24_000;

const metasSchema = z.array(
	z.object({
		name: z.string(),
		speaker_uuid: z.string(),
		styles: z.array(z.object({ id: z.number().int(), name: z.string(), type: z.string() })),
	}),
);

export type VoicevoxStyle = { id: number; speaker: string; speakerUuid: string; name: string; modelPath: string };

/** The AudioQuery fields we tune; CORE's JSON carries more, which pass through untouched. */
export type AudioQuery = {
	speedScale: number;
	pitchScale: number;
	intonationScale: number;
	volumeScale: number;
	prePhonemeLength: number;
	postPhonemeLength: number;
	[key: string]: unknown;
};

export class VoicevoxError extends Error {
	constructor(
		readonly code: number,
		what: string,
		message: string,
	) {
		super(`VOICEVOX ${what} failed: ${message} (${code})`);
	}
}

export type VoicevoxConfig = {
	coreLibrary: string;
	onnxruntimeLibrary: string;
	openJtalkDictDir: string;
	modelsDir: string;
	acceleration: AccelerationMode;
	/** 0 = let CORE decide. */
	cpuThreads: number;
};

export type Voicevox = {
	readonly gpu: boolean;
	/** Talk styles in every VVM under `modelsDir`. Models load on first use of one of their styles. */
	readonly styles: ReadonlyMap<number, VoicevoxStyle>;
	audioQueryFromKana(kana: string, styleId: number): AudioQuery;
	/** Returns a 24 kHz 16-bit mono WAV. */
	synthesis(query: AudioQuery, styleId: number): Uint8Array;
	close(): void;
};

/** Binds VOICEVOX CORE's C API. Call only from a worker thread. */
export function openVoicevox(config: VoicevoxConfig): Voicevox {
	const { symbols: vv, close: unload } = dlopen(config.coreLibrary, {
		voicevox_onnxruntime_load_once: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
		voicevox_open_jtalk_rc_new: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
		voicevox_open_jtalk_rc_delete: { args: [FFIType.ptr], returns: FFIType.void },
		voicevox_synthesizer_new: { args: [FFIType.ptr, FFIType.ptr, FFIType.u64, FFIType.ptr], returns: FFIType.i32 },
		voicevox_synthesizer_delete: { args: [FFIType.ptr], returns: FFIType.void },
		voicevox_synthesizer_is_gpu_mode: { args: [FFIType.ptr], returns: FFIType.bool },
		voicevox_voice_model_file_open: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
		voicevox_voice_model_file_create_metas_json: { args: [FFIType.ptr], returns: FFIType.ptr },
		voicevox_voice_model_file_delete: { args: [FFIType.ptr], returns: FFIType.void },
		voicevox_synthesizer_load_voice_model: { args: [FFIType.ptr, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
		voicevox_synthesizer_create_audio_query_from_kana: {
			args: [FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.ptr],
			returns: FFIType.i32,
		},
		voicevox_synthesizer_synthesis: {
			args: [FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.bool, FFIType.ptr, FFIType.ptr],
			returns: FFIType.i32,
		},
		voicevox_error_result_to_message: { args: [FFIType.i32], returns: FFIType.cstring },
		voicevox_string_free: { args: [FFIType.ptr], returns: FFIType.void },
		voicevox_bytes_free: { args: [FFIType.ptr], returns: FFIType.void },
	});
	const check = (code: number, what: string) => {
		if (code !== 0) throw new VoicevoxError(code, what, String(vv.voicevox_error_result_to_message(code)));
	};
	const required = (p: Pointer | null, what: string): Pointer => {
		if (p === null) throw new Error(`VOICEVOX ${what} returned NULL`);
		return p;
	};
	const take = (out: OutPointer, what: string) => required(out.value, what);

	// The by-value option structs below fit in one register each under the SysV ABI (see CLAUDE.md).
	const onnxruntime = new OutPointer();
	check(vv.voicevox_onnxruntime_load_once(cstr(config.onnxruntimeLibrary), onnxruntime.ptr), "load onnxruntime");
	const openJtalk = new OutPointer();
	check(vv.voicevox_open_jtalk_rc_new(cstr(config.openJtalkDictDir), openJtalk.ptr), "open_jtalk_rc_new");
	const synthesizerOut = new OutPointer();
	const initOptions = ACCELERATION[config.acceleration] | (BigInt(config.cpuThreads) << 32n);
	check(
		vv.voicevox_synthesizer_new(
			take(onnxruntime, "onnxruntime"),
			take(openJtalk, "open_jtalk"),
			initOptions,
			synthesizerOut.ptr,
		),
		"synthesizer_new",
	);
	const synthesizer = take(synthesizerOut, "synthesizer");

	const styles = new Map<number, VoicevoxStyle>();
	for (const file of readdirSync(config.modelsDir)
		.filter((f) => f.endsWith(".vvm"))
		.sort()) {
		const modelPath = `${config.modelsDir}/${file}`;
		withModel(modelPath, (model) => {
			const json = required(pointer(vv.voicevox_voice_model_file_create_metas_json(model)), "metas");
			const metas = metasSchema.parse(JSON.parse(takeString(json, vv.voicevox_string_free)));
			for (const speaker of metas) {
				for (const style of speaker.styles) {
					if (style.type !== "talk" && style.type !== "streaming_talk") continue;
					styles.set(style.id, {
						id: style.id,
						speaker: speaker.name,
						speakerUuid: speaker.speaker_uuid,
						name: style.name,
						modelPath,
					});
				}
			}
		});
	}

	function withModel<T>(path: string, f: (model: Pointer) => T): T {
		const out = new OutPointer();
		check(vv.voicevox_voice_model_file_open(cstr(path), out.ptr), `open ${path}`);
		const model = take(out, "voice model");
		try {
			return f(model);
		} finally {
			vv.voicevox_voice_model_file_delete(model);
		}
	}

	const loaded = new Set<string>();
	const ensureLoaded = (styleId: number) => {
		const style = styles.get(styleId);
		if (!style) throw new Error(`VOICEVOX style ${styleId} is not installed`);
		if (loaded.has(style.modelPath)) return;
		withModel(style.modelPath, (model) =>
			check(vv.voicevox_synthesizer_load_voice_model(synthesizer, model, LOAD_MODEL_SKIP_EXISTING), "load voice model"),
		);
		loaded.add(style.modelPath);
	};

	return {
		gpu: vv.voicevox_synthesizer_is_gpu_mode(synthesizer),
		styles,
		audioQueryFromKana(kana, styleId) {
			ensureLoaded(styleId);
			const out = new OutPointer();
			check(
				vv.voicevox_synthesizer_create_audio_query_from_kana(synthesizer, cstr(kana), styleId, out.ptr),
				`audio query for ${JSON.stringify(kana)}`,
			);
			return JSON.parse(takeString(take(out, "audio query"), vv.voicevox_string_free)) as AudioQuery;
		},
		synthesis(query, styleId) {
			ensureLoaded(styleId);
			const length = new OutPointer();
			const wav = new OutPointer();
			check(
				vv.voicevox_synthesizer_synthesis(synthesizer, cstr(JSON.stringify(query)), styleId, true, length.ptr, wav.ptr),
				"synthesis",
			);
			const bytes = take(wav, "wav");
			try {
				return new Uint8Array(toArrayBuffer(bytes, 0, length.number)).slice();
			} finally {
				vv.voicevox_bytes_free(bytes);
			}
		},
		close() {
			vv.voicevox_synthesizer_delete(synthesizer);
			vv.voicevox_open_jtalk_rc_delete(take(openJtalk, "open_jtalk"));
			unload();
		},
	};
}
