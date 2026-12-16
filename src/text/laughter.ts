/**
 * A run of lowercase `w` standing on its own (no Latin letter or digit beside it) is laughter: `それなwww` →
 * `それな笑`. Mecari reads 「笑」 as わら in context. A run becomes one 笑 however long it is, since the count is
 * noise. Capital `W` and `w` inside words (`wow`, `new`) stay letters. Expects NFKC text, so `ｗ` is already `w`.
 */
export function readLaughter(text: string): string {
	return text.replace(/(?<![A-Za-z0-9])w+(?![A-Za-z0-9])/g, "笑");
}
