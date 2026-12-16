import { dlopen, FFIType, toArrayBuffer } from "bun:ffi";
import { cstr, pointer } from "../../native/ffi.ts";

export const AQUESTALK_PRESETS = ["f1", "f2", "f3", "m1", "m2", "r1", "jgr", "imd1", "dvd"] as const;
export type AquesTalkPreset = (typeof AQUESTALK_PRESETS)[number];

/** Error codes from aqtk1_lnx_man.pdf. 200–204 mean the input was too long for one call. */
const ERRORS: Record<number, string> = {
	100: "other error",
	101: "out of memory",
	105: "undefined reading symbol",
	106: "invalid tag",
	107: "tag too long or missing '>'",
	108: "invalid tag value",
	200: "input too long",
	201: "too many symbols in one phrase",
	202: "input too long",
	203: "out of heap memory",
	204: "input too long",
};

export class AquesTalkError extends Error {
	constructor(
		readonly code: number,
		readonly input: string,
	) {
		super(`AquesTalk error ${code} (${ERRORS[code] ?? "unknown"}) for ${JSON.stringify(input)}`);
	}
	get tooLong(): boolean {
		return this.code >= 200 && this.code <= 204 && this.code !== 203;
	}
}

const SYMBOLS = {
	AquesTalk_Synthe_Utf8: { args: [FFIType.ptr, FFIType.i32, FFIType.ptr], returns: FFIType.ptr },
	AquesTalk_FreeWave: { args: [FFIType.ptr], returns: FFIType.void },
	AquesTalk_SetDevKey: { args: [FFIType.ptr], returns: FFIType.i32 },
} as const;

type Library = ReturnType<typeof dlopen<typeof SYMBOLS>>;

export type AquesTalk = {
	/** Synthesizes one 音声記号列 into an 8 kHz 16-bit mono WAV. `speed` is 50–300 (%). */
	synthesize(preset: AquesTalkPreset, koe: string, speed: number): Uint8Array;
	close(): void;
};

/**
 * Binds the SDK's per-preset libraries under `lib64Dir` (`<preset>/libAquesTalk.so`, the SDK's own layout).
 * Each preset is opened on first use and kept open. Call only from a worker thread.
 */
export function openAquesTalk(lib64Dir: string, devKey?: string): AquesTalk {
	const libraries = new Map<AquesTalkPreset, Library>();
	const load = (preset: AquesTalkPreset) => {
		let library = libraries.get(preset);
		if (!library) {
			library = dlopen(`${lib64Dir}/${preset}/libAquesTalk.so`, SYMBOLS);
			// Must precede the library's first synthesis. A wrong key may still return 0 (by design), so the result
			// only catches obvious mistakes.
			if (devKey && library.symbols.AquesTalk_SetDevKey(cstr(devKey)) !== 0) {
				library.close();
				throw new Error(`AquesTalk rejected the dev key for preset ${preset}`);
			}
			libraries.set(preset, library);
		}
		return library.symbols;
	};

	return {
		synthesize(preset, koe, speed) {
			const lib = load(preset);
			const size = new Int32Array(1);
			const wav = pointer(lib.AquesTalk_Synthe_Utf8(cstr(koe), Math.round(speed), size));
			const length = size[0] ?? 0;
			if (wav === null) throw new AquesTalkError(length, koe);
			try {
				return new Uint8Array(toArrayBuffer(wav, 0, length)).slice();
			} finally {
				lib.AquesTalk_FreeWave(wav);
			}
		},
		close() {
			for (const library of libraries.values()) library.close();
			libraries.clear();
		},
	};
}
