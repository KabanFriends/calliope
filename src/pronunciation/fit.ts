import type { AccentPhrase, Sentence } from "./accent-phrase.ts";
import { moraVowel } from "./mora.ts";

/** A mora with a flag for "pitch falls after this one", so edits can keep the nucleus in place. */
export type MarkedMora = { kana: string; nucleus: boolean };

export function markMoras({ moras, accent }: AccentPhrase): MarkedMora[] {
	return moras.map((kana, i) => ({ kana, nucleus: i + 1 === accent }));
}

/**
 * Removes sequences no engine accepts (a leading ー or っ, っっ, っー). A removed nucleus moves to the preceding mora.
 */
export function repairMoras(moras: readonly MarkedMora[]): MarkedMora[] {
	const out: MarkedMora[] = [];
	for (const mora of moras) {
		const prev = out.at(-1);
		const special = mora.kana === "ー" || mora.kana === "っ";
		if (special && (prev === undefined || prev.kana === "っ")) {
			if (mora.nucleus && prev) prev.nucleus = true;
		} else {
			out.push({ ...mora });
		}
	}
	// Mecari puts at most one fall in a phrase; keep the first if that ever changes.
	let seen = false;
	for (const mora of out) {
		if (mora.nucleus && seen) mora.nucleus = false;
		seen ||= mora.nucleus;
	}
	return out;
}

/** Closest-sounding replacements for moras an engine may lack, tried before splitting. */
const SUBSTITUTES: Record<string, string[]> = {
	ゔぁ: ["ば"],
	ゔぃ: ["び"],
	ゔ: ["ぶ"],
	ゔぇ: ["べ"],
	ゔぉ: ["ぼ"],
	ゔゅ: ["びゅ"],
	ぢ: ["じ"],
	ぢゃ: ["じゃ"],
	ぢゅ: ["じゅ"],
	ぢぇ: ["じぇ"],
	ぢょ: ["じょ"],
	づ: ["ず"],
	を: ["お"],
	ゐ: ["い"],
	ゑ: ["え"],
};
const LARGE: Record<string, string> = {
	ぁ: "あ",
	ぃ: "い",
	ぅ: "う",
	ぇ: "え",
	ぉ: "お",
	ゃ: "や",
	ゅ: "ゆ",
	ょ: "よ",
	ゎ: "わ",
};

/** Rewrites one mora into moras the engine accepts; may return none. `prev` is the last mora already emitted. */
function fitMora(kana: string, accepted: ReadonlySet<string>, prev: string | undefined): string[] {
	if (accepted.has(kana)) return [kana];
	if (kana === "ー") {
		const vowel = prev === undefined ? undefined : moraVowel(prev);
		return vowel !== undefined && accepted.has(vowel) ? [vowel] : [];
	}
	const substitute = SUBSTITUTES[kana];
	if (substitute) return substitute.flatMap((s) => fitMora(s, accepted, prev));
	const [base, small] = [...kana];
	if (base !== undefined && small !== undefined) {
		const head = fitMora(base, accepted, prev);
		return [...head, ...fitMora(LARGE[small] ?? small, accepted, head.at(-1) ?? prev)];
	}
	return [];
}

function fitPhrase(phrase: AccentPhrase, accepted: ReadonlySet<string>): MarkedMora[] {
	const out: MarkedMora[] = [];
	for (const mora of markMoras(phrase)) {
		const fitted = fitMora(mora.kana, accepted, out.at(-1)?.kana);
		// The fall stays after the last mora that replaces the nucleus, or the one before if it vanished.
		out.push(...fitted.map((kana, i) => ({ kana, nucleus: mora.nucleus && i === fitted.length - 1 })));
		const last = out.at(-1);
		if (mora.nucleus && fitted.length === 0 && last) last.nucleus = true;
	}
	return repairMoras(out);
}

/**
 * Adapts a sentence to an engine's mora inventory. Phrases left empty are dropped and pass their pause to the
 * phrase before them; a sentence left empty yields undefined.
 */
export function fitSentence(sentence: Sentence, accepted: ReadonlySet<string>): Sentence | undefined {
	const phrases: AccentPhrase[] = [];
	for (const phrase of sentence.phrases) {
		const moras = fitPhrase(phrase, accepted);
		const prev = phrases.at(-1);
		if (moras.length === 0) {
			if (prev && phrase.pauseAfter) prev.pauseAfter = true;
			continue;
		}
		phrases.push({
			moras: moras.map((m) => m.kana),
			accent: moras.findIndex((m) => m.nucleus) + 1,
			pauseAfter: phrase.pauseAfter,
		});
	}
	return phrases.length > 0 ? { phrases, question: sentence.question } : undefined;
}
