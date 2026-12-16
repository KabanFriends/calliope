import { describe, expect, test } from "bun:test";
import { applyDictionary, parseReading } from "./dictionary.ts";

const entry = (surface: string, reading: string) => ({ surface, reading });

describe("applyDictionary", () => {
	test("replaces every occurrence", () => {
		expect(applyDictionary("草草草", [entry("草", "ワラ")])).toBe("ワラワラワラ");
	});

	test("priority order resolves overlaps, not length", () => {
		const tower = entry("東京タワー", "トーキョータワー");
		const tokyo = entry("東京", "トンキン");
		expect(applyDictionary("東京タワーと東京", [tower, tokyo])).toBe("トーキョータワーとトンキン");
		expect(applyDictionary("東京タワーと東京", [tokyo, tower])).toBe("トンキンタワーとトンキン");
	});

	test("a lower-priority entry still matches where it does not overlap", () => {
		const entries = [entry("ab", "エービー"), entry("bc", "ビーシー")];
		expect(applyDictionary("abc bc", entries)).toBe("エービーc ビーシー");
	});

	test("an occurrence blocked by overlap does not hide a later one", () => {
		// "aa" at 0 is blocked by "xa"; the scan must retry at 1 and find "aa" at 2.
		const entries = [entry("xa", "エックスエー"), entry("aa", "ダブルエー")];
		expect(applyDictionary("xaaa", entries)).toBe("エックスエーダブルエー");
	});

	test("matches across width and ASCII case", () => {
		expect(applyDictionary("ｗｗＷ", [entry("w", "ワラ")])).toBe("ワラワラワラ");
		expect(applyDictionary("DISCORD", [entry("Discord", "ディスコード")])).toBe("ディスコード");
		expect(applyDictionary("ｶﾊﾞﾝ", [entry("カバン", "カバンチャン")])).toBe("カバンチャン");
	});

	test("empty dictionary only normalizes", () => {
		expect(applyDictionary("ＡＢＣ", [])).toBe("ABC");
		expect(applyDictionary("Wow Discord", [entry("discord", "ディスコード")])).toBe("Wow ディスコード");
	});
});

describe("parseReading", () => {
	test("accepts kana and returns katakana", () => {
		expect(parseReading("かばん ちゃん")).toBe("カバンチャン");
		expect(parseReading("ﾃﾞｨｽｺｰﾄﾞ")).toBe("ディスコード");
		expect(parseReading("ヴぁー")).toBe("ヴァー");
	});
	test("rejects anything else", () => {
		expect(parseReading("kaban")).toBeUndefined();
		expect(parseReading("鞄")).toBeUndefined();
		expect(parseReading("")).toBeUndefined();
	});
});
