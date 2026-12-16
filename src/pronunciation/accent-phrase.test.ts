import { describe, expect, test } from "bun:test";
import { buildSentences } from "./accent-phrase.ts";
import type { MecariToken } from "./mecari.ts";

/** `"はし|^2"`: `|` marks a phrase start, `^n` a fall after mora n; `sil-m`, `∅` and `*` pass through as-is. */
function tok(surface: string, ...parts: string[]): MecariToken {
	return {
		surface,
		parts: parts.map((spec) => {
			const match = /^(.*?)(\|)?(?:\^(\d+))?$/.exec(spec);
			const [, pron = "", start, fall] = match ?? [];
			if (pron.startsWith("sil-") || pron === "∅" || pron === "*") return { pron, accent: null };
			return { pron, accent: { phraseStart: start === "|", downPitch: Number(fall ?? 0) } };
		}),
	};
}

describe("buildSentences", () => {
	test("phrases with local accents and a question", () => {
		// 今日は東京へ行きますか？
		const sentences = buildSentences([
			tok("今日", "きょー|^1"),
			tok("は", "わ"),
			tok("東京", "とーきょー|"),
			tok("へ", "え"),
			tok("行き", "いき|"),
			tok("ます", "ます^1"),
			tok("か", "か"),
			tok("?", "sil-m"),
		]);
		expect(sentences).toEqual([
			{
				question: true,
				phrases: [
					{ moras: ["きょ", "ー", "わ"], accent: 1, pauseAfter: false },
					{ moras: ["と", "ー", "きょ", "ー", "え"], accent: 0, pauseAfter: false },
					{ moras: ["い", "き", "ま", "す", "か"], accent: 3, pauseAfter: false },
				],
			},
		]);
	});

	test("splits sentences at terminators and marks pauses", () => {
		// え、本当！？すごいね。
		const sentences = buildSentences([
			tok("え", "え|"),
			tok("、", "sil-m"),
			tok("本当", "ほんとー|"),
			tok("!", "∅"),
			tok("?", "sil-m"),
			tok("すごい", "すごい|^2"),
			tok("ね", "ね"),
			tok("。", "sil-m"),
		]);
		expect(sentences.map((s) => s.question)).toEqual([true, false]);
		expect(sentences[0]?.phrases.map((p) => p.pauseAfter)).toEqual([true, false]);
		expect(sentences[1]?.phrases).toEqual([{ moras: ["す", "ご", "い", "ね"], accent: 2, pauseAfter: false }]);
	});

	test("a token with several parts can start several phrases", () => {
		const [sentence] = buildSentences([tok("3.14", "さん|^1", "てん", "いち|", "よん^1")]);
		expect(sentence?.phrases.map((p) => [p.moras.join(""), p.accent])).toEqual([
			["さんてん", 1],
			["いちよん", 3],
		]);
	});

	test("drops silent and unknown parts and leading pauses", () => {
		const sentences = buildSentences([tok("<", "sil-s"), tok("?", "*"), tok("あ", "あ|"), tok(">", "∅")]);
		expect(sentences).toEqual([{ question: false, phrases: [{ moras: ["あ"], accent: 0, pauseAfter: false }] }]);
	});

	test("repairs sequences engines reject, keeping the nucleus", () => {
		const [sentence] = buildSentences([tok("ー", "ー|"), tok("っ", "っ"), tok("あっー", "あっっー^3")]);
		expect(sentence?.phrases).toEqual([{ moras: ["あ", "っ"], accent: 2, pauseAfter: false }]);
	});

	test("nothing pronounceable yields no sentences", () => {
		expect(buildSentences([])).toEqual([]);
		expect(buildSentences([tok("!", "∅"), tok("。", "sil-m")])).toEqual([]);
	});
});
