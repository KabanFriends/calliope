// Port of getReadableContents from the previous bot (.ref/discord-talk-bot/src/text/content.ts),
// speech mode only (URLs omitted). Unlike the reference, emoji are read: Mecari verbalizes Unicode emoji itself
// (😀 → にっこりわらう), and custom emoji are read by name.
import parse from "discord-markdown-parser";

type SingleASTNode = ReturnType<typeof parse>[number];

export type MentionResolver = {
	/** Member display name, falling back to the user's display name. */
	user(id: string): string | undefined;
	/** Guild channel name; undefined for DM channels or unknown IDs. */
	channel(id: string): string | undefined;
	role(id: string): string | undefined;
};

export type MessageContent = {
	readonly content: string;
	readonly attachments: readonly { readonly contentType: string | null }[];
	/** Names of the stickers sent with the message. */
	readonly stickers: readonly string[];
};

const SKIN_TONES = /[\u{1F3FB}-\u{1F3FF}]/gu;

export function readableContent(message: MessageContent, mentions: MentionResolver, now = new Date()): string {
	// Read after the text, each in <> like the other placeholders so it stands apart; `_` as a space, as for custom
	// emoji, because Mecari reads it アンダーバー.
	const stickers = message.stickers.map((name) => `<${name.replaceAll("_", " ")}>`).join("");
	if (message.content) {
		return extract(parse(message.content, "extended"), mentions, now).join("") + stickers;
	}
	if (stickers) return stickers;
	for (const { contentType } of message.attachments) {
		if (contentType?.startsWith("image/")) return "<画像>";
		if (contentType?.startsWith("video")) return "<動画>";
		if (contentType?.startsWith("audio")) return "<音声>";
	}
	return message.attachments.length > 0 ? "<添付ファイル>" : "<添付データ>";
}

function extract(nodes: SingleASTNode[], mentions: MentionResolver, now: Date): string[] {
	const parts: string[] = [];
	for (const node of nodes) {
		switch (node.type) {
			case "br":
				parts.push("\n");
				continue;
			case "codeBlock":
				parts.push("<プログラム>");
				continue;
			case "spoiler":
				parts.push("<ネタバレ>");
				continue;
			case "emoji":
				// Mecari reads "_" as アンダーバー.
				parts.push(` ${node.name.replaceAll("_", " ")} `);
				continue;
			case "twemoji":
				// Mecari would also read the tone (👍🏽 → さむずあっぷ ちゅーかんのはだいろ).
				parts.push(node.name.replace(SKIN_TONES, ""));
				continue;
			case "url":
				if (isBareUrl(node)) {
					parts.push("<URL>");
					continue;
				}
				break;
			case "everyone":
				parts.push("@everyone");
				continue;
			case "here":
				parts.push("@here");
				continue;
			case "user":
				parts.push(`@${mentions.user(node.id) ?? "ユーザー"}`);
				continue;
			case "channel":
				parts.push(`#${mentions.channel(node.id) ?? "チャンネル"}`);
				continue;
			case "role":
				parts.push(`@${mentions.role(node.id) ?? "ロール"}`);
				continue;
			case "timestamp": {
				const text = formatTimestamp(new Date(Number.parseInt(node.timestamp, 10) * 1000), node.format, now);
				if (text !== undefined) parts.push(`<${text}>`);
				continue;
			}
		}
		if (typeof node.content === "string") {
			parts.push(node.content);
		} else if (Array.isArray(node.content)) {
			parts.push(...extract(node.content, mentions, now));
		}
	}
	return parts;
}

function isBareUrl(node: SingleASTNode): boolean {
	const [first] = Array.isArray(node.content) ? node.content : [];
	return first?.type === "text" && first.content === node.target;
}

const WEEKDAYS: Record<string, string> = {
	Sun: "日",
	Mon: "月",
	Tue: "火",
	Wed: "水",
	Thu: "木",
	Fri: "金",
	Sat: "土",
};

const jstFormat = new Intl.DateTimeFormat("en-US", {
	timeZone: "Asia/Tokyo",
	hourCycle: "h23",
	year: "numeric",
	month: "numeric",
	day: "numeric",
	weekday: "short",
	hour: "numeric",
	minute: "numeric",
	second: "numeric",
});

function jst(date: Date) {
	const p = Object.fromEntries(jstFormat.formatToParts(date).map(({ type, value }) => [type, value]));
	const n = (key: string) => Number(p[key]);
	return {
		date: `${n("year")}年${n("month")}月${n("day")}日`,
		time: `${n("hour")}時${n("minute")}分`,
		second: `${n("second")}秒`,
		weekday: `${WEEKDAYS[p.weekday ?? ""] ?? ""}曜日`,
	};
}

type RelativeUnit = readonly [limitSeconds: number, unitSeconds: number, label: string];
const YEARS: RelativeUnit = [Number.POSITIVE_INFINITY, 31536000, "年"];
const RELATIVE_UNITS: readonly RelativeUnit[] = [
	[60, 1, "秒"],
	[3600, 60, "分"],
	[86400, 3600, "時間"],
	[2592000, 86400, "日"],
	[31536000, 2592000, "ヶ月"],
];

function formatTimestamp(date: Date, format: string | undefined, now: Date): string | undefined {
	const t = jst(date);
	switch (format) {
		case "t":
			return t.time;
		case "T":
			return `${t.time}${t.second}`;
		case "d":
		case "D":
			return t.date;
		case undefined:
		case "f":
			return `${t.date} ${t.time}`;
		case "F":
			return `${t.date} ${t.weekday} ${t.time}`;
		case "R": {
			const diff = (date.getTime() - now.getTime()) / 1000;
			const abs = Math.abs(diff);
			const [, unit, label] = RELATIVE_UNITS.find(([limit]) => abs < limit) ?? YEARS;
			return `${Math.round(abs / unit)}${label}${diff < 0 ? "前" : "後"}`;
		}
		default:
			return undefined;
	}
}
