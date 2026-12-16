import { describe, expect, test } from "bun:test";
import type { Sentence } from "../pronunciation/accent-phrase.ts";
import { toAquesTalkNotation } from "./aquestalk/notation.ts";
import { toVoicevoxKana } from "./voicevox/notation.ts";

const question: Sentence = {
	question: true,
	phrases: [
		{ moras: ["きょ", "ー", "わ"], accent: 1, pauseAfter: false },
		{ moras: ["と", "ー", "きょ", "ー", "え"], accent: 0, pauseAfter: true },
		{ moras: ["い", "き", "ま", "す", "か"], accent: 3, pauseAfter: false },
	],
};
const statement: Sentence = { ...question, question: false };

describe("AquesTalk1 notation", () => {
	test("marks nuclei only, separates phrases and terminates", () => {
		expect(toAquesTalkNotation(question)).toBe("きょ'ーわ/とーきょーえ、いきま'すか？");
		expect(toAquesTalkNotation(statement)).toBe("きょ'ーわ/とーきょーえ、いきま'すか。");
	});
});

describe("VOICEVOX kana", () => {
	test("marks every phrase, spells out long vowels, no terminator", () => {
		expect(toVoicevoxKana(question)).toBe("キョ'オワ/トオキョオエ'、イキマ'スカ？");
		expect(toVoicevoxKana(statement)).toBe("キョ'オワ/トオキョオエ'、イキマ'スカ");
	});

	test("long vowel after ん and repeated long vowels", () => {
		const s: Sentence = { question: false, phrases: [{ moras: ["ん", "ー", "ー"], accent: 1, pauseAfter: false }] };
		expect(toVoicevoxKana(s)).toBe("ン'ンン");
	});
});

describe("engine-specific moras", () => {
	const s: Sentence = { question: false, phrases: [{ moras: ["ゔぁ", "くぉ"], accent: 1, pauseAfter: false }] };
	test("AquesTalk1 has くぉ but no ゔ", () => {
		expect(toAquesTalkNotation(s)).toBe("ば'くぉ。");
	});
	test("VOICEVOX has ゔ but no くぉ", () => {
		expect(toVoicevoxKana(s)).toBe("ヴァ'クオ");
	});
	test("ゐ becomes い in both", () => {
		const archaic: Sentence = { question: true, phrases: [{ moras: ["ゐ"], accent: 0, pauseAfter: false }] };
		expect(toVoicevoxKana(archaic)).toBe("イ'？");
	});
});
