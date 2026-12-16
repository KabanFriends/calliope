import type { Sentence } from "../../pronunciation/accent-phrase.ts";
import { fitSentence } from "../../pronunciation/fit.ts";
import type { AquesTalkVersion } from "./library.ts";
import { ACCEPTED_MORAS } from "./moras.generated.ts";

/**
 * Renders a sentence as an AquesTalk1 音声記号列: hiragana, `'` after the nucleus mora (none for flat phrases),
 * `/` between phrases or `、` where a pause follows, and a closing `。` or `？`. Only moras the given SDK version
 * accepts are used. Undefined if nothing is pronounceable.
 */
export function toAquesTalkNotation(sentence: Sentence, version: AquesTalkVersion): string | undefined {
	const fitted = fitSentence(sentence, ACCEPTED_MORAS[version]);
	if (!fitted) return undefined;
	const phrases = fitted.phrases.map(({ moras, accent, pauseAfter }, i) => {
		const text = moras.map((mora, j) => (j + 1 === accent ? `${mora}'` : mora)).join("");
		return text + (i === fitted.phrases.length - 1 ? "" : pauseAfter ? "、" : "/");
	});
	return phrases.join("") + (fitted.question ? "？" : "。");
}
