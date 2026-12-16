// bun scripts/voicevox-bench.ts [cpu|gpu] [cpu_num_threads] [vvm] [style_id]
import { CString, dlopen, FFIType, type Pointer, ptr, read } from "bun:ffi";

const [mode = "cpu", threadsArg = "0", vvm = "0.vvm", styleArg = "3"] = process.argv.slice(2);
const root = `${new URL("..", import.meta.url).pathname}vendor/voicevox_core/`;
const ACCELERATION = { cpu: 1, gpu: 2 } as const;
const ON_EXISTING_SKIP = 2;
const styleId = Number(styleArg);

const { symbols: vv } = dlopen(`${root}c_api/lib/libvoicevox_core.so`, {
	voicevox_onnxruntime_load_once: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
	voicevox_open_jtalk_rc_new: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
	// VoicevoxInitializeOptions {i32 mode; u16 threads} is passed by value in one register (SysV).
	voicevox_synthesizer_new: { args: [FFIType.ptr, FFIType.ptr, FFIType.u64, FFIType.ptr], returns: FFIType.i32 },
	voicevox_synthesizer_is_gpu_mode: { args: [FFIType.ptr], returns: FFIType.bool },
	voicevox_voice_model_file_open: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.i32 },
	voicevox_synthesizer_load_voice_model: { args: [FFIType.ptr, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
	voicevox_voice_model_file_delete: { args: [FFIType.ptr], returns: FFIType.void },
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

const cstr = (s: string) => Buffer.from(`${s}\0`);
const out = () => new BigUint64Array(1);
const outPtr = (o: BigUint64Array) => read.ptr(ptr(o)) as Pointer;
function check(code: number, what: string) {
	if (code !== 0) throw new Error(`${what}: ${vv.voicevox_error_result_to_message(code)} (${code})`);
}
function timed<T>(f: () => T): [T, number] {
	const t = performance.now();
	const r = f();
	return [r, performance.now() - t];
}

const onnxruntimeDir = process.env.VOICEVOX_ORT_DIR ?? `${root}onnxruntime/lib`;
const onnxruntimePath = cstr(`${onnxruntimeDir}/libvoicevox_onnxruntime.so.1.17.3`);
const ortOut = out();
const [, tOrt] = timed(() =>
	// VoicevoxLoadOnnxruntimeOptions {const char* filename} is passed as that pointer.
	check(vv.voicevox_onnxruntime_load_once(ptr(onnxruntimePath), ptr(ortOut)), "load onnxruntime"),
);

const jtalkOut = out();
check(vv.voicevox_open_jtalk_rc_new(cstr(`${root}dict/open_jtalk_dic_utf_8-1.11`), ptr(jtalkOut)), "open_jtalk");

const synthOut = out();
const initOptions = BigInt(ACCELERATION[mode as keyof typeof ACCELERATION]) | (BigInt(Number(threadsArg)) << 32n);
const [, tInit] = timed(() =>
	check(vv.voicevox_synthesizer_new(outPtr(ortOut), outPtr(jtalkOut), initOptions, ptr(synthOut)), "synthesizer_new"),
);
const synth = outPtr(synthOut);

const modelOut = out();
check(vv.voicevox_voice_model_file_open(cstr(`${root}models/vvms/${vvm}`), ptr(modelOut)), "model open");
const [, tLoad] = timed(() =>
	check(vv.voicevox_synthesizer_load_voice_model(synth, outPtr(modelOut), ON_EXISTING_SKIP), "load model"),
);
vv.voicevox_voice_model_file_delete(outPtr(modelOut));

console.log(
	`mode=${mode} gpu=${vv.voicevox_synthesizer_is_gpu_mode(synth)} threads=${threadsArg} model=${vvm} style=${styleId}`,
);
console.log(`init ort ${tOrt.toFixed(0)} ms, synthesizer ${tInit.toFixed(0)} ms, load model ${tLoad.toFixed(0)} ms`);

function synthesize(kana: string) {
	const queryOut = out();
	const [, tQuery] = timed(() =>
		check(
			vv.voicevox_synthesizer_create_audio_query_from_kana(synth, cstr(kana), styleId, ptr(queryOut)),
			"audio query",
		),
	);
	const queryPtr = outPtr(queryOut);
	const query = new CString(queryPtr).toString();
	vv.voicevox_string_free(queryPtr);

	const lenOut = out();
	const wavOut = out();
	const [, tSynth] = timed(() =>
		check(vv.voicevox_synthesizer_synthesis(synth, cstr(query), styleId, true, ptr(lenOut), ptr(wavOut)), "synthesis"),
	);
	const bytes = Number(lenOut[0]);
	vv.voicevox_bytes_free(outPtr(wavOut));
	return { tQuery, tSynth, audioSec: (bytes - 44) / (24_000 * 2) };
}

const texts = {
	short: "コンニチワ'",
	medium: "キョ'オワ/イ'イ/テ'ンキデスネ、サンポニ'/イキマ'ショオ",
	long: "アシタワ'/ア'メガ/フ'ルソオナノデ、カ'サオ/ワスレナイヨ'オニ、キ'オ/ツケテ'/クダサ'イ、ディスコ'オドノ/ヨミアゲボ'ットオ/ツク'ッテイマス",
};

synthesize(texts.short);
for (const [name, kana] of Object.entries(texts)) {
	const runs = Array.from({ length: 5 }, () => synthesize(kana));
	const med = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? Number.NaN;
	const tSynth = med(runs.map((r) => r.tSynth));
	const tQuery = med(runs.map((r) => r.tQuery));
	const audioSec = runs[0]?.audioSec ?? Number.NaN;
	console.log(
		`${name.padEnd(6)} audio ${audioSec.toFixed(2)} s | query ${tQuery.toFixed(1)} ms | synth ${tSynth.toFixed(0)} ms | RTF ${(tSynth / 1000 / audioSec).toFixed(3)}`,
	);
}
