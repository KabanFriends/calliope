import { CString, dlopen, FFIType, type Pointer, ptr, read } from "bun:ffi";

export type MecariAccent = {
	readonly phraseStart: boolean;
	/** 1-based mora within this part after which pitch falls; 0 for none. */
	readonly downPitch: number;
};

export type MecariPart = {
	/** Hiragana pronunciation, or a special marker: "∅", "*", "sil-s" | "sil-m" | "sil-l". */
	readonly pron: string;
	readonly accent: MecariAccent | null;
};

export type MecariToken = {
	readonly surface: string;
	readonly parts: readonly MecariPart[];
};

export type Mecari = {
	analyze(text: string): MecariToken[];
	close(): void;
};

function cstr(s: string): Buffer {
	return Buffer.from(`${s}\0`, "utf8");
}

export function openMecari(libraryPath: string, modelPath: string): Mecari {
	const { symbols: lib, close: unload } = dlopen(libraryPath, {
		calliope_mecari_open: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
		calliope_mecari_close: { args: [FFIType.ptr], returns: FFIType.void },
		calliope_mecari_analyze: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
		calliope_mecari_free_string: { args: [FFIType.ptr], returns: FFIType.void },
	});

	const takeString = (p: Pointer): string => {
		try {
			return new CString(p).toString();
		} finally {
			lib.calliope_mecari_free_string(p);
		}
	};

	const errorOut = new BigUint64Array(1);
	const handle = lib.calliope_mecari_open(cstr(modelPath), ptr(errorOut));
	if (handle === null) {
		const errorPtr = read.ptr(ptr(errorOut)) as Pointer | 0;
		const message = errorPtr ? takeString(errorPtr) : "unknown error";
		unload();
		throw new Error(`Failed to open Mecari model: ${message}`);
	}

	let open = true;
	return {
		analyze(text) {
			if (!open) throw new Error("Mecari is closed");
			const out = lib.calliope_mecari_analyze(handle, cstr(text));
			if (out === null) throw new Error("calliope_mecari_analyze returned NULL");
			return parseAnalysis(takeString(out));
		},
		close() {
			if (!open) return;
			open = false;
			lib.calliope_mecari_close(handle);
			unload();
		},
	};
}

function parseAnalysis(json: string): MecariToken[] {
	const value: unknown = JSON.parse(json);
	if (isRecord(value) && typeof value.error === "string") {
		throw new Error(`Mecari analysis failed: ${value.error}`);
	}
	if (!isRecord(value) || !Array.isArray(value.tokens) || !value.tokens.every(isToken)) {
		throw new Error(`Unexpected Mecari output: ${json.slice(0, 200)}`);
	}
	return value.tokens;
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null;
}

function isToken(v: unknown): v is MecariToken {
	return isRecord(v) && typeof v.surface === "string" && Array.isArray(v.parts) && v.parts.every(isPart);
}

function isPart(v: unknown): v is MecariPart {
	if (!isRecord(v) || typeof v.pron !== "string") return false;
	const a = v.accent;
	return a === null || (isRecord(a) && typeof a.phraseStart === "boolean" && typeof a.downPitch === "number");
}
