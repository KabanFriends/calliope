import { describe, expect, test } from "bun:test";
import type { AccentPhrase, Sentence } from "./accent-phrase.ts";
import { fitSentence, repairMoras } from "./fit.ts";

const phrase = (moras: string, accent = 0, pauseAfter = false): AccentPhrase => ({
	moras: moras.split(" "),
	accent,
	pauseAfter,
});
const sentence = (...phrases: AccentPhrase[]): Sentence => ({ phrases, question: false });
const fit = (accepted: string, ...phrases: AccentPhrase[]) =>
	fitSentence(sentence(...phrases), new Set(accepted.split(" ")))?.phrases;

describe("fitSentence", () => {
	test("keeps accepted moras unchanged", () => {
		expect(fit("か ば ん", phrase("か ば ん", 2))).toEqual([phrase("か ば ん", 2)]);
	});

	test("substitutes close sounds", () => {
		expect(fit("ば い お り ん", phrase("ゔぁ い お り ん", 1))).toEqual([phrase("ば い お り ん", 1)]);
		expect(fit("ず じゃ", phrase("づ ぢゃ"))).toEqual([phrase("ず じゃ")]);
	});

	test("splits unknown contracted moras, keeping the fall after the last part", () => {
		expect(fit("く お と", phrase("くぉ ー と", 1))).toEqual([phrase("く お お と", 2)]);
	});

	test("spells out ー only when the engine lacks it", () => {
		expect(fit("と きょ お ー", phrase("と ー きょ ー"))).toEqual([phrase("と ー きょ ー")]);
		expect(fit("と きょ お", phrase("と ー きょ ー"))).toEqual([phrase("と お きょ お")]);
	});

	test("a dropped nucleus moves to the preceding mora", () => {
		expect(fit("あ い", phrase("あ ぢゅ い", 2))).toEqual([phrase("あ い", 1)]);
	});

	test("an emptied phrase passes its pause back and an emptied sentence is undefined", () => {
		expect(fit("あ", phrase("あ"), phrase("ゐ", 0, true), phrase("あ"))).toEqual([phrase("あ", 0, true), phrase("あ")]);
		expect(fit("あ", phrase("ゐ"))).toBeUndefined();
	});
});

describe("repairMoras", () => {
	const m = (kana: string, nucleus = false) => ({ kana, nucleus });
	test("drops leading ー and っ, and っ followed by っ or ー", () => {
		expect(repairMoras([m("ー"), m("っ"), m("あ"), m("っ"), m("っ", true), m("ー")])).toEqual([m("あ"), m("っ", true)]);
	});
	test("keeps only the first nucleus", () => {
		expect(repairMoras([m("あ", true), m("い", true)])).toEqual([m("あ", true), m("い")]);
	});
});
