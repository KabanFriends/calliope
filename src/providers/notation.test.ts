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
		expect(toAquesTalkNotation(question, "1.7.1")).toBe("きょ'ーわ/とーきょーえ、いきま'すか？");
		expect(toAquesTalkNotation(statement, "1.7.1")).toBe("きょ'ーわ/とーきょーえ、いきま'すか。");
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
	// Holds for AquesTalk1 1.7.1 and 2.0 alike.
	const s: Sentence = { question: false, phrases: [{ moras: ["ゔぁ", "を"], accent: 1, pauseAfter: false }] };
	test("AquesTalk1 has を but no ゔ", () => {
		expect(toAquesTalkNotation(s, "1.7.1")).toBe("ば'を。");
	});
	test("VOICEVOX has ゔ but no を", () => {
		expect(toVoicevoxKana(s)).toBe("ヴァ'オ");
	});
	test("ゐ becomes い in both", () => {
		const archaic: Sentence = { question: true, phrases: [{ moras: ["ゐ"], accent: 0, pauseAfter: false }] };
		expect(toVoicevoxKana(archaic)).toBe("イ'？");
	});
});
