import { expect, test } from "bun:test";
import { moraVowel, splitMoras, toHiragana } from "./mora.ts";

test("splits contracted and special moras", () => {
	expect(splitMoras("とーきょー")).toEqual(["と", "ー", "きょ", "ー"]);
	expect(splitMoras("えーっと")).toEqual(["え", "ー", "っ", "と"]);
	expect(splitMoras("ゔぁいおりん")).toEqual(["ゔぁ", "い", "お", "り", "ん"]);
});

test("small kana without a base becomes large", () => {
	expect(splitMoras("ぁぃ")).toEqual(["あ", "い"]);
	expect(splitMoras("んゃ")).toEqual(["ん", "や"]);
	expect(splitMoras("きゃぁ")).toEqual(["きゃ", "あ"]);
});

test("drops non-kana and accepts katakana", () => {
	expect(splitMoras("sil-m")).toEqual([]);
	expect(splitMoras("∅")).toEqual([]);
	expect(splitMoras("カバン")).toEqual(["か", "ば", "ん"]);
	expect(toHiragana("ヴァ")).toBe("ゔぁ");
});

test("mora vowels", () => {
	expect(moraVowel("きょ")).toBe("お");
	expect(moraVowel("ふぁ")).toBe("あ");
	expect(moraVowel("ん")).toBe("ん");
	expect(moraVowel("っ")).toBeUndefined();
	expect(moraVowel("ー")).toBeUndefined();
});
