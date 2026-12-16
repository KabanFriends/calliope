import { type MarkedMora, repairMoras } from "./fit.ts";
import type { MecariToken } from "./mecari.ts";
import { splitMoras } from "./mora.ts";

/** Provider-neutral prosody. Renderers turn this into each engine's own notation. */
export type AccentPhrase = {
	/** Hiragana moras as pronounced ("きょ", "ー", "っ", "ん"). Never empty, never starts with ー or っ. */
	moras: string[];
	/** 1-based mora after which pitch falls; 0 for a flat (平板) phrase. */
	accent: number;
	/** A pause follows this phrase (from 、 … < and similar). Meaningless on a sentence's last phrase. */
	pauseAfter: boolean;
};

export type Sentence = {
	phrases: AccentPhrase[];
	question: boolean;
};

/** Token surfaces that end a sentence. Mecari normalizes full-width forms (？！．) to ASCII. */
const TERMINATORS = new Set(["。", ".", "?", "!", "｡"]);

/**
 * Groups one line's Mecari tokens into sentences of accent phrases. Mecari drops newlines without starting a new
 * phrase, so callers must analyze each line separately.
 */
export function buildSentences(tokens: MecariToken[]): Sentence[] {
	const sentences: Sentence[] = [];
	let phrases: AccentPhrase[] = [];
	let draft: MarkedMora[] = [];
	let question = false;
	let terminated = false;

	const closePhrase = () => {
		const phrase = finishPhrase(draft);
		draft = [];
		if (phrase) phrases.push(phrase);
	};
	const closeSentence = () => {
		closePhrase();
		if (phrases.length > 0) sentences.push({ phrases, question });
		phrases = [];
		question = false;
		terminated = false;
	};

	for (const token of tokens) {
		if (TERMINATORS.has(token.surface)) {
			// A run like "!?" belongs to the sentence it ends.
			terminated = true;
			if (token.surface === "?") question = true;
			continue;
		}
		for (const part of token.parts) {
			const { pron, accent } = part;
			if (pron.startsWith("sil-")) {
				closePhrase();
				const last = phrases.at(-1);
				if (last) last.pauseAfter = true;
				continue;
			}
			const moras = splitMoras(pron);
			if (moras.length === 0) continue; // ∅, *, or nothing pronounceable
			if (terminated) closeSentence();
			if (accent?.phraseStart) closePhrase();
			const fall = accent?.downPitch ?? 0;
			draft.push(...moras.map((kana, i) => ({ kana, nucleus: i + 1 === fall })));
		}
	}
	closeSentence();
	return sentences;
}

function finishPhrase(draft: MarkedMora[]): AccentPhrase | undefined {
	const moras = repairMoras(draft);
	if (moras.length === 0) return undefined;
	return { moras: moras.map((m) => m.kana), accent: moras.findIndex((m) => m.nucleus) + 1, pauseAfter: false };
}
