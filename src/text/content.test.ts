import { describe, expect, test } from "bun:test";
import { type MentionResolver, readableContent } from "./content.ts";

const USER = "123456789012345678";
const CHANNEL = "223456789012345678";
const ROLE = "323456789012345678";

const mentions: MentionResolver = {
	user: (id) => (id === USER ? "かばん" : undefined),
	channel: (id) => (id === CHANNEL ? "雑談" : undefined),
	role: (id) => (id === ROLE ? "管理者" : undefined),
};

const read = (content: string, now?: Date) =>
	readableContent({ content, attachments: [], stickers: [] }, mentions, now);

describe("readableContent", () => {
	test("keeps plain text and markdown content", () => {
		expect(read("**太字**と`コード`")).toBe("太字とコード");
	});

	test("replaces code blocks and spoilers with placeholders", () => {
		expect(read("見て\n```js\nx()\n```")).toBe("見て\n<プログラム>");
		expect(read("犯人は||ヤス||")).toBe("犯人は<ネタバレ>");
	});

	test("keeps Unicode emoji for Mecari, without skin tones", () => {
		expect(read("草😀")).toBe("草😀");
		expect(read("了解👍🏽")).toBe("了解👍");
		expect(read("🇯🇵")).toBe("🇯🇵");
	});

	test("reads custom emoji by name, underscores as spaces", () => {
		expect(read("草<:pepe_laugh:423456789012345678>")).toBe("草 pepe laugh ");
		expect(read("<a:party_blob:423456789012345679>")).toBe(" party blob ");
	});

	test("omits bare URLs but reads link text", () => {
		expect(read("これ https://example.com 見て")).toBe("これ <URL> 見て");
		expect(read("[公式](https://example.com)")).toBe("公式");
	});

	test("resolves mentions with fallbacks", () => {
		expect(read(`<@${USER}> <#${CHANNEL}> <@&${ROLE}>`)).toBe("@かばん #雑談 @管理者");
		expect(read("<@999999999999999999> <#999999999999999999> <@&999999999999999999>")).toBe(
			"@ユーザー #チャンネル @ロール",
		);
		expect(read("@everyone @here")).toBe("@everyone @here");
	});

	describe("timestamps in JST", () => {
		// 2025-12-06T05:46:40Z = 2025-12-06 (Sat) 14:46:40 JST
		const ts = 1765000000;
		test.each([
			["t", "<14時46分>"],
			["T", "<14時46分40秒>"],
			["d", "<2025年12月6日>"],
			["D", "<2025年12月6日>"],
			["f", "<2025年12月6日 14時46分>"],
			["F", "<2025年12月6日 土曜日 14時46分>"],
		])("format %s", (format, expected) => {
			expect(read(`<t:${ts}:${format}>`)).toBe(expected);
		});

		test("default format", () => {
			expect(read(`<t:${ts}>`)).toBe("<2025年12月6日 14時46分>");
		});

		test("midnight JST does not depend on the host time zone", () => {
			// 2025-12-06T15:00:00Z = 2025-12-07 0:00 JST
			expect(read("<t:1765033200:f>")).toBe("<2025年12月7日 0時0分>");
		});

		test("relative time is measured from the real timestamp", () => {
			const now = new Date(ts * 1000);
			expect(read(`<t:${ts - 30}:R>`, now)).toBe("<30秒前>");
			expect(read(`<t:${ts + 5 * 60}:R>`, now)).toBe("<5分後>");
			expect(read(`<t:${ts - 3 * 3600}:R>`, now)).toBe("<3時間前>");
			expect(read(`<t:${ts + 2 * 86400}:R>`, now)).toBe("<2日後>");
			expect(read(`<t:${ts - 60 * 86400}:R>`, now)).toBe("<2ヶ月前>");
			expect(read(`<t:${ts - 2 * 31536000}:R>`, now)).toBe("<2年前>");
		});
	});

	describe("messages without text", () => {
		const attach = (...types: (string | null)[]) =>
			readableContent(
				{ content: "", attachments: types.map((contentType) => ({ contentType })), stickers: [] },
				mentions,
			);
		test.each([
			[["image/png"], "<画像>"],
			[["video/mp4"], "<動画>"],
			[["audio/ogg"], "<音声>"],
			[["application/pdf"], "<添付ファイル>"],
			[[null], "<添付ファイル>"],
			[["application/pdf", "image/png"], "<画像>"],
		])("%p → %s", (types, expected) => {
			expect(attach(...types)).toBe(expected);
		});
		test("no attachments", () => {
			expect(attach()).toBe("<添付データ>");
		});
	});

	describe("stickers", () => {
		const sticker = (content: string, ...stickers: string[]) =>
			readableContent({ content, attachments: [], stickers }, mentions);
		test("read by name instead of a placeholder", () => {
			expect(sticker("", "ずんだもん_おはよう")).toBe("<ずんだもん おはよう>");
			expect(sticker("", "a", "b")).toBe("<a><b>");
		});
		test("read after the text", () => {
			expect(sticker("おはよう", "Wumpus")).toBe("おはよう<Wumpus>");
		});
	});
});
