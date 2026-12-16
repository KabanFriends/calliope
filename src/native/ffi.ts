import { CString, type Pointer, ptr, read } from "bun:ffi";

/** NUL-terminated UTF-8 buffer for `const char*` arguments. Keep it referenced until the call returns. */
export function cstr(s: string): Buffer {
	return Buffer.from(`${s}\0`, "utf8");
}

/** Normalizes a `ptr`-typed return value; NULL becomes `null`. */
export function pointer(value: Pointer | bigint | number | null): Pointer | null {
	if (value === null) return null;
	const n = Number(value);
	return n === 0 ? null : (n as Pointer);
}

/** A slot for `T** out` parameters. */
export class OutPointer {
	readonly #slot = new BigUint64Array(1);
	get ptr(): Pointer {
		return ptr(this.#slot);
	}
	get value(): Pointer | null {
		return pointer(read.ptr(ptr(this.#slot)));
	}
	get number(): number {
		return Number(this.#slot[0]);
	}
}

/** Copies a C string and releases it with `free`. */
export function takeString(p: Pointer, free: (p: Pointer) => void): string {
	try {
		return new CString(p).toString();
	} finally {
		free(p);
	}
}
