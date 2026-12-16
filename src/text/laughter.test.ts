import { expect, test } from "bun:test";
import { MAX_LAUGHS, readLaughter } from "./laughter.ts";

test("standalone runs of w become one わら per w", () => {
	expect(readLaughter("それなw")).toBe("それなわら");
	expect(readLaughter("草www")).toBe("草わらわらわら");
	expect(readLaughter("はいw了解")).toBe("はいわら了解");
	expect(readLaughter("w")).toBe("わら");
	expect(readLaughter("いいね ww 最高")).toBe("いいね わらわら 最高");
	expect(readLaughter("おはようw\nまたねww")).toBe("おはようわら\nまたねわらわら");
});

test("long runs stop at the cap", () => {
	expect(readLaughter("w".repeat(20))).toBe("わら".repeat(MAX_LAUGHS));
});

test("w inside Latin words or beside digits stays a letter", () => {
	expect(readLaughter("wow new aws")).toBe("wow new aws");
	expect(readLaughter("3w")).toBe("3w");
	expect(readLaughter("w2")).toBe("w2");
});

test("capital W is a letter, alone or mixed into a run", () => {
	expect(readLaughter("W杯")).toBe("W杯");
	expect(readLaughter("それなW")).toBe("それなW");
	expect(readLaughter("wwW")).toBe("wwW");
});
