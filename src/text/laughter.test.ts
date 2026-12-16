import { expect, test } from "bun:test";
import { readLaughter } from "./laughter.ts";

test("standalone runs of w become one 笑", () => {
	expect(readLaughter("それなw")).toBe("それな笑");
	expect(readLaughter("草wwwwwwww")).toBe("草笑");
	expect(readLaughter("はいw了解")).toBe("はい笑了解");
	expect(readLaughter("w")).toBe("笑");
	expect(readLaughter("いいね ww 最高")).toBe("いいね 笑 最高");
	expect(readLaughter("おはようw\nまたねww")).toBe("おはよう笑\nまたね笑");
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
