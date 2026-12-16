import type { Sentence } from "../../pronunciation/accent-phrase.ts";
import { fitSentence } from "../../pronunciation/fit.ts";
import { ACCEPTED_MORAS } from "./moras.generated.ts";

/**
 * Renders a sentence as VOICEVOX CORE's AquesTalk-like kana: katakana, exactly one `'` per phrase (after the last
 * mora when flat), `/` or `、` between phrases, and `？` only at the very end. ー is not accepted, so fitting spells
 * it out as its vowel. There is no sentence terminator, so each call to CORE gets one sentence. Undefined if nothing
 * is pronounceable.
 */
export function toVoicevoxKana(sentence: Sentence): string | undefined {
	const fitted = fitSentence(sentence, ACCEPTED_MORAS);
	if (!fitted) return undefined;
	const phrases = fitted.phrases.map(({ moras, accent, pauseAfter }, i) => {
		const nucleus = accent === 0 ? moras.length : accent;
		const text = moras.map((mora, j) => toKatakana(mora) + (j + 1 === nucleus ? "'" : "")).join("");
		return text + (i === fitted.phrases.length - 1 ? "" : pauseAfter ? "、" : "/");
	});
	return phrases.join("") + (fitted.question ? "？" : "");
}

function toKatakana(text: string): string {
	return text.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}
