const SMALL = new Set("ぁぃぅぇぉゃゅょゎ");
const SPECIAL = new Set("ーっん");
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

/** Katakana → hiragana; everything else unchanged. */
export function toHiragana(text: string): string {
	return text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/**
 * Splits a hiragana pronunciation into moras ("きょー" → ["きょ", "ー"]).
 * Characters that are not hiragana or ー are dropped. A small kana with no base to attach to becomes its large form.
 */
export function splitMoras(pron: string): string[] {
	const moras: string[] = [];
	// Whether a small kana may join the last mora: only a plain kana that is not ー, っ, ん or a repaired orphan.
	let attachable = false;
	for (const c of toHiragana(pron)) {
		if (!/[ぁ-ゖー]/.test(c)) continue;
		if (SMALL.has(c) && attachable) {
			moras[moras.length - 1] += c;
			attachable = false;
		} else if (SMALL.has(c)) {
			moras.push(LARGE[c] ?? c);
		} else {
			moras.push(c);
			attachable = !SPECIAL.has(c);
		}
	}
	return moras;
}

const VOWEL_ROWS: [vowel: string, chars: string][] = [
	["あ", "あかがさざただなはばぱまやらわぁゃゎ"],
	["い", "いきぎしじちぢにひびぴみりゐぃ"],
	["う", "うくぐすずつづぬふぶぷむゆるゔぅゅ"],
	["え", "えけげせぜてでねへべぺめれゑぇ"],
	["お", "おこごそぞとどのほぼぽもよろをぉょ"],
];
const VOWEL = new Map(VOWEL_ROWS.flatMap(([vowel, chars]) => [...chars].map((c) => [c, vowel] as const)));

/** The vowel a mora ends in ("きょ" → "お"), "ん" for ん, or undefined for ー and っ. */
export function moraVowel(mora: string): string | undefined {
	const c = mora.at(-1) ?? "";
	return c === "ん" ? "ん" : VOWEL.get(c);
}
