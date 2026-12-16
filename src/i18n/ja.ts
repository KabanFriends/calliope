/** Base catalog: its shape defines `Catalog`, so every other language must provide every key. */
export const ja = {
	join: {
		title: "接続しました",
		voiceChannel: "ボイスチャンネル",
		textChannel: "読み上げるチャンネル",
		hint: "「;」で始まるメッセージは読み上げません。「s」と送るか ⏩ でリアクションするとスキップします。",
	},
	leave: { title: "切断しました" },
	setvoice: { done: (voice: string) => `声を「${voice}」に設定しました。` },
	skip: { done: "スキップしました。" },
	errors: {
		notInVoice: "先にボイスチャンネルに参加してから実行してください。",
		cannotJoin: (channel: string) => `${channel} に接続または発言する権限がありません。`,
		cannotRead: (channel: string) => `${channel} を読む権限がありません。`,
		unknownVoice: "候補の中から声を選んでください。",
		notConnected: "ボイスチャンネルに接続していません。",
		failed: "エラーが発生しました。",
	},
	/** Spoken text, so written to read well, not to look good. */
	speech: {
		joined: (name: string) => `${name}さんが入室しました`,
		left: (name: string) => `${name}さんが退室しました`,
		connected: "接続しました",
		truncated: "、以下略",
	},
};

type Widen<T> = {
	[K in keyof T]: T[K] extends string
		? string
		: T[K] extends (...args: infer A) => string
			? (...args: A) => string
			: Widen<T[K]>;
};
export type Catalog = Widen<typeof ja>;
