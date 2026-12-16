import { dlopen, FFIType } from "bun:ffi";
import { z } from "zod";
import { cstr, OutPointer, pointer, takeString } from "../native/ffi.ts";

const accentSchema = z.object({
	phraseStart: z.boolean(),
	/** 1-based mora within this part after which pitch falls; 0 for none. */
	downPitch: z.number().int().nonnegative(),
});

const partSchema = z.object({
	/** Hiragana pronunciation, or a special marker: "∅", "*", "sil-s" | "sil-m" | "sil-l". */
	pron: z.string(),
	accent: accentSchema.nullable(),
});

const tokenSchema = z.object({
	surface: z.string(),
	parts: z.array(partSchema),
});

const analysisSchema = z.union([z.object({ tokens: z.array(tokenSchema) }), z.object({ error: z.string() })]);

export type MecariAccent = z.infer<typeof accentSchema>;
export type MecariPart = z.infer<typeof partSchema>;
export type MecariToken = z.infer<typeof tokenSchema>;

export type Mecari = {
	analyze(text: string): MecariToken[];
	close(): void;
};

export function openMecari(libraryPath: string, modelPath: string): Mecari {
	const { symbols: lib, close: unload } = dlopen(libraryPath, {
		calliope_mecari_open: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
		calliope_mecari_close: { args: [FFIType.ptr], returns: FFIType.void },
		calliope_mecari_analyze: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
		calliope_mecari_free_string: { args: [FFIType.ptr], returns: FFIType.void },
	});
	const free = lib.calliope_mecari_free_string;

	const error = new OutPointer();
	const handle = pointer(lib.calliope_mecari_open(cstr(modelPath), error.ptr));
	if (handle === null) {
		const message = error.value ? takeString(error.value, free) : "unknown error";
		unload();
		throw new Error(`Failed to open Mecari model: ${message}`);
	}

	let open = true;
	return {
		analyze(text) {
			if (!open) throw new Error("Mecari is closed");
			const out = pointer(lib.calliope_mecari_analyze(handle, cstr(text)));
			if (out === null) throw new Error("calliope_mecari_analyze returned NULL");
			const result = analysisSchema.parse(JSON.parse(takeString(out, free)));
			if ("error" in result) throw new Error(`Mecari analysis failed: ${result.error}`);
			return result.tokens;
		},
		close() {
			if (!open) return;
			open = false;
			lib.calliope_mecari_close(handle);
			unload();
		},
	};
}
