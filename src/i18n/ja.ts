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
	voicesettings: {
		title: (voice: string) => `${voice} の設定`,
		params: { speed: "速さ", pitch: "高さ", intonation: "抑揚", volume: "音量" },
		format: { speed: "%", pitch: "", intonation: "%", volume: "%" },
		unsupported: (voice: string, param: string) => `${voice} では「${param}」を変更できません。`,
		outOfRange: (param: string, min: number, max: number) => `「${param}」は ${min}〜${max} で指定してください。`,
	},
	settings: {
		title: "サーバー設定",
		updated: "サーバー設定を変更しました",
		language: "言語",
		readUsername: "名前を読み上げる",
		announceVoiceState: "入退室を読み上げる",
		maxLength: "最大文字数",
		on: "オン",
		off: "オフ",
		noPermission: "設定を変更するには「サーバー管理」の権限が必要です。",
	},
	dict: {
		added: "単語を登録しました",
		updated: "読みを変更しました",
		removed: "単語を削除しました",
		word: "単語",
		reading: "読み",
		priority: "優先順位",
		moved: (word: string, position: number) => `「${word}」を辞書の ${position} 番目に移動しました。`,
		title: "辞書",
		previous: "前へ",
		next: "次へ",
		empty: "辞書は空です。「/dict add」で登録できます。",
		page: (page: number, pages: number, total: number) => `${page} / ${pages} ページ（全 ${total} 件）`,
		invalidReading: "読みはひらがな・カタカナで入力してください。",
		invalidWord: (max: number) => `単語は 1〜${max} 文字で入力してください。`,
		full: (max: number) => `辞書には最大 ${max} 件まで登録できます。`,
		notFound: (word: string) => `辞書に「${word}」はありません。`,
	},
	about: {
		button: "このボットについて",
		title: "Calliope について",
		description: "ボイスチャンネルでメッセージを読み上げる、日本語の読み上げボットです。",
		aquestalk: "AquesTalk1（株式会社アクエスト）",
		separator: "、",
		pronunciation: "読みとアクセント",
		mecari: (url: string) => `[Mecari](${url})（Google、Apache License 2.0）`,
	},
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
		truncated: "、以下省略",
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
