/** A server dictionary entry. A dictionary is an ordered list: earlier entries win overlaps. */
export type DictionaryEntry = { surface: string; reading: string };

/**
 * Normalizes text before matching: NFKC (full-width Latin, half-width katakana) and lower-case ASCII. Applied to both
 * the message and stored surfaces, so `ｗ`, `Ｗ` and `W` all match `w`.
 */
export function normalizeForMatch(text: string): string {
	return text.normalize("NFKC").replace(/[A-Z]/g, (c) => c.toLowerCase());
}

/**
 * Parses a user-supplied reading: hiragana, katakana and ー only, spaces ignored. Returns katakana, which Mecari
 * reads literally and still accents in context (hiragana gets split into odd words). Undefined if invalid.
 */
export function parseReading(input: string): string | undefined {
	const kana = input.normalize("NFKC").replace(/\s/g, "");
	if (!/^[ぁ-ゖァ-ヺー]+$/.test(kana)) return undefined;
	return kana.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

/**
 * Replaces dictionary surfaces with their readings. Each entry, in priority order, claims its occurrences left to
 * right, skipping any that overlap a span already claimed by an earlier entry. Returns NFKC text that keeps its
 * original case outside replacements, since later steps tell `W` from laughter `w`.
 */
export function applyDictionary(text: string, entries: readonly DictionaryEntry[]): string {
	const original = text.normalize("NFKC");
	// Lower-casing ASCII keeps every index, so spans found here slice `original` too.
	const normalized = normalizeForMatch(original);
	const claimed: { start: number; end: number; reading: string }[] = [];
	for (const { surface, reading } of entries) {
		const needle = normalizeForMatch(surface);
		if (needle.length === 0) continue;
		for (let start = normalized.indexOf(needle); start !== -1; ) {
			const end = start + needle.length;
			const free = claimed.every((c) => end <= c.start || c.end <= start);
			if (free) claimed.push({ start, end, reading });
			start = normalized.indexOf(needle, free ? end : start + 1);
		}
	}
	claimed.sort((a, b) => a.start - b.start);
	let out = "";
	let cursor = 0;
	for (const { start, end, reading } of claimed) {
		out += original.slice(cursor, start) + reading;
		cursor = end;
	}
	return out + original.slice(cursor);
}
