/** Longer runs of laughter are capped, so `wwwwwwwwwwww` doesn't drag on. */
export const MAX_LAUGHS = 6;

/**
 * A run of lowercase `w` standing on its own (no Latin letter or digit beside it) is laughter: `それなwww` →
 * `それなわらわらわら`, one わら per `w` up to `MAX_LAUGHS`. Written in hiragana because Mecari reads the kanji 「笑」
 * as えみ or しょう unless a word comes before it. Capital `W` and `w` inside words (`wow`, `new`) stay letters.
 * Expects NFKC text, so `ｗ` is already `w`.
 */
export function readLaughter(text: string): string {
	return text.replace(/(?<![A-Za-z0-9])w+(?![A-Za-z0-9])/g, (run) => "わら".repeat(Math.min(run.length, MAX_LAUGHS)));
}
