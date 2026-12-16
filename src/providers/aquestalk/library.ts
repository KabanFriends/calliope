import { dlopen, FFIType, toArrayBuffer } from "bun:ffi";
import { existsSync } from "node:fs";
import { cstr, pointer } from "../../native/ffi.ts";

/**
 * Supported SDK versions. 1.7.1 is preferred for its sound but no longer sold; 2.0 is what can be bought, licensed
 * with a dev key. Which one is mounted is detected, not configured.
 */
export const AQUESTALK_VERSIONS = ["1.7.1", "2.0"] as const;
export type AquesTalkVersion = (typeof AQUESTALK_VERSIONS)[number];

/** Every preset any supported SDK version ships (1.7.1 lacks f3). What is installed comes from `installedPresets`. */
export const AQUESTALK_PRESETS = ["f1", "f2", "f3", "m1", "m2", "r1", "jgr", "imd1", "dvd"] as const;
export type AquesTalkPreset = (typeof AQUESTALK_PRESETS)[number];

/**
 * Display names, as AQUEST's online demo (a-quest.com/demo) labels them. The demo names only the first six; it lists
 * jgr, imd1 and dvd by code alone, so they keep their codes.
 */
export const AQUESTALK_PRESET_NAMES: Record<AquesTalkPreset, string> = {
	f1: "女声1",
	f2: "女声2",
	f3: "女声3",
	m1: "男声1",
	m2: "男声2",
	r1: "ロボット1",
	jgr: "JGR",
	imd1: "IMD1",
	dvd: "DVD",
};

/** The presets present under `lib64Dir`, in `AQUESTALK_PRESETS` order. */
export function installedPresets(lib64Dir: string): AquesTalkPreset[] {
	return AQUESTALK_PRESETS.filter((preset) => existsSync(`${lib64Dir}/${preset}/libAquesTalk.so`));
}

/** Error codes from the SDK manuals (1.7.1 prog_guide_linux.pdf, 2.0 aqtk1_lnx_man.pdf). 200–204 mean too long. */
const ERRORS: Record<number, string> = {
	100: "other error",
	101: "out of memory",
	102: "undefined reading symbol",
	103: "negative prosody duration",
	104: "internal error (undefined delimiter)",
	105: "undefined reading symbol",
	106: "invalid tag",
	107: "tag too long or missing '>'",
	108: "invalid tag value",
	200: "input too long",
	201: "too many symbols in one phrase",
	202: "input too long",
	203: "out of heap memory",
	204: "input too long",
	205: "license key missing or invalid",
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
} as const;
/** Only in SDK 2.0+, which is how the version is told apart. */
const DEV_KEY_SYMBOLS = { AquesTalk_SetDevKey: { args: [FFIType.ptr], returns: FFIType.i32 } } as const;

type Library = ReturnType<typeof dlopen<typeof SYMBOLS>>;

/** Tells the SDK version apart by whether its libraries export `AquesTalk_SetDevKey` (added in 2.0). */
export function detectVersion(lib64Dir: string): AquesTalkVersion {
	const [preset] = installedPresets(lib64Dir);
	if (!preset) throw new Error(`no AquesTalk1 presets in ${lib64Dir}`);
	try {
		dlopen(`${lib64Dir}/${preset}/libAquesTalk.so`, DEV_KEY_SYMBOLS).close();
		return "2.0";
	} catch {
		return "1.7.1";
	}
}

export type AquesTalk = {
	version: AquesTalkVersion;
	/** Synthesizes one 音声記号列 into an 8 kHz 16-bit mono WAV. `speed` is 50–300 (%). */
	synthesize(preset: AquesTalkPreset, koe: string, speed: number): Uint8Array;
	close(): void;
};

/**
 * Binds the SDK's per-preset libraries under `lib64Dir` (`<preset>/libAquesTalk.so`, the SDK's own layout).
 * Each preset is opened on first use and kept open. Call only from a worker thread.
 */
export function openAquesTalk(lib64Dir: string, devKey?: string): AquesTalk {
	const version = detectVersion(lib64Dir);
	if (devKey && version === "1.7.1") {
		throw new Error("AQUESTALK_DEV_KEY is set, but SDK 1.7.1 has no license key interface; unset it");
	}
	const libraries = new Map<AquesTalkPreset, Library>();
	const load = (preset: AquesTalkPreset) => {
		let library = libraries.get(preset);
		if (!library) {
			const path = `${lib64Dir}/${preset}/libAquesTalk.so`;
			library = dlopen(path, SYMBOLS);
			if (devKey) {
				try {
					setDevKey(path, devKey);
				} catch (error) {
					library.close();
					throw new Error(`AquesTalk dev key for preset ${preset}: ${(error as Error).message}`);
				}
			}
			libraries.set(preset, library);
		}
		return library.symbols;
	};
	// A key is applied as each preset loads; load them all now so a bad key fails at startup, not on first speech.
	if (devKey) for (const preset of installedPresets(lib64Dir)) load(preset);

	return {
		version,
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

/**
 * Must precede the library's first synthesis. Opening the same path again yields the same loaded library, so the key
 * applies to the instance that synthesizes. A wrong key may still return 0 (by design), so the result only catches
 * obvious mistakes.
 */
function setDevKey(path: string, key: string) {
	const handle = dlopen(path, DEV_KEY_SYMBOLS);
	try {
		if (handle.symbols.AquesTalk_SetDevKey(cstr(key)) !== 0) throw new Error("key rejected");
	} finally {
		handle.close();
	}
}
