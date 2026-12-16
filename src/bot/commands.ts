import {
	ChannelType,
	PermissionFlagsBits,
	type RESTPostAPIChatInputApplicationCommandsJSONBody,
	SlashCommandBuilder,
	type SlashCommandStringOption,
} from "discord.js";
import { PARAM_BOUNDS } from "../speech/voice-params.ts";

/** Limits on dictionary entries, checked by the /dict handler. */
export const DICT_LIMITS = { wordLength: 50, readingLength: 50, entries: 1000 } as const;
/** Discord's limit on autocomplete suggestions. */
export const MAX_CHOICES = 25;
export const MAX_LENGTH_BOUNDS = { min: 10, max: 2000 } as const;

/** Text channels `/join` can read from. A voice channel means its built-in text chat. */
export const READABLE_CHANNEL_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildVoice,
	ChannelType.GuildAnnouncement,
] as const;

const leave = (name: string) =>
	new SlashCommandBuilder()
		.setName(name)
		.setDescription("Leave the voice channel")
		.setDescriptionLocalizations({ ja: "ボイスチャンネルから切断します" })
		.setContexts(0);

/** Names and descriptions follow each user's client locale via Discord's localizations. */
export const COMMANDS: RESTPostAPIChatInputApplicationCommandsJSONBody[] = [
	new SlashCommandBuilder()
		.setName("join")
		.setDescription("Join your voice channel and read a text channel aloud")
		.setDescriptionLocalizations({ ja: "参加中のボイスチャンネルに接続して、テキストチャンネルを読み上げます" })
		.setContexts(0)
		.addChannelOption((option) =>
			option
				.setName("channel")
				.setNameLocalizations({ ja: "チャンネル" })
				.setDescription("Channel to read (default: the voice channel's own chat)")
				.setDescriptionLocalizations({ ja: "読み上げるチャンネル（省略時はボイスチャンネルのチャット）" })
				.addChannelTypes(...READABLE_CHANNEL_TYPES),
		)
		.toJSON(),
	leave("leave").toJSON(),
	leave("disconnect").toJSON(),
	new SlashCommandBuilder()
		.setName("setvoice")
		.setDescription("Choose the voice your messages are read in")
		.setDescriptionLocalizations({ ja: "自分のメッセージを読み上げる声を選びます" })
		.setContexts(0)
		.addStringOption((option) =>
			option
				.setName("voice")
				.setNameLocalizations({ ja: "声" })
				.setDescription("Type to search, e.g. ずんだもん")
				.setDescriptionLocalizations({ ja: "入力して検索（例: ずんだもん）" })
				.setRequired(true)
				.setAutocomplete(true),
		)
		.toJSON(),
	new SlashCommandBuilder()
		.setName("skip")
		.setDescription("Stop reading and clear every queued message")
		.setDescriptionLocalizations({ ja: "読み上げを止めて、待機中のメッセージもすべて破棄します" })
		.setContexts(0)
		.toJSON(),
	new SlashCommandBuilder()
		.setName("voicesettings")
		.setNameLocalizations({ ja: "声の設定" })
		.setDescription("Show or change your voice's speed, pitch, intonation and volume")
		.setDescriptionLocalizations({ ja: "自分の声の速さ・高さ・抑揚・音量を表示または変更します" })
		.setContexts(0)
		.addIntegerOption((o) =>
			o
				.setName("speed")
				.setNameLocalizations({ ja: "速さ" })
				.setDescription("Percent of normal (VOICEVOX 50–200, AquesTalk 50–300)")
				.setDescriptionLocalizations({ ja: "標準を100とした割合（VOICEVOX 50〜200、AquesTalk 50〜300）" })
				.setMinValue(PARAM_BOUNDS.speed.min)
				.setMaxValue(PARAM_BOUNDS.speed.max),
		)
		.addIntegerOption((o) =>
			o
				.setName("pitch")
				.setNameLocalizations({ ja: "高さ" })
				.setDescription("−15 to 15, 0 is normal (VOICEVOX only)")
				.setDescriptionLocalizations({ ja: "−15〜15、0が標準（VOICEVOXのみ）" })
				.setMinValue(PARAM_BOUNDS.pitch.min)
				.setMaxValue(PARAM_BOUNDS.pitch.max),
		)
		.addIntegerOption((o) =>
			o
				.setName("intonation")
				.setNameLocalizations({ ja: "抑揚" })
				.setDescription("Percent of normal, 0–200 (VOICEVOX only)")
				.setDescriptionLocalizations({ ja: "標準を100とした割合、0〜200（VOICEVOXのみ）" })
				.setMinValue(PARAM_BOUNDS.intonation.min)
				.setMaxValue(PARAM_BOUNDS.intonation.max),
		)
		.addIntegerOption((o) =>
			o
				.setName("volume")
				.setNameLocalizations({ ja: "音量" })
				.setDescription("Percent of normal, 0–200 (VOICEVOX only)")
				.setDescriptionLocalizations({ ja: "標準を100とした割合、0〜200（VOICEVOXのみ）" })
				.setMinValue(PARAM_BOUNDS.volume.min)
				.setMaxValue(PARAM_BOUNDS.volume.max),
		)
		.toJSON(),
	new SlashCommandBuilder()
		.setName("settings")
		.setNameLocalizations({ ja: "サーバー設定" })
		.setDescription("Show or change how this server is read aloud")
		.setDescriptionLocalizations({ ja: "このサーバーの読み上げ設定を表示または変更します" })
		.setContexts(0)
		.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
		.addStringOption((o) =>
			o
				.setName("language")
				.setNameLocalizations({ ja: "言語" })
				.setDescription("Language of the bot's replies")
				.setDescriptionLocalizations({ ja: "ボットの返信の言語" })
				.addChoices({ name: "日本語", value: "ja" }, { name: "English", value: "en" }),
		)
		.addBooleanOption((o) =>
			o
				.setName("read_username")
				.setNameLocalizations({ ja: "名前を読み上げ" })
				.setDescription("Read the sender's name before each message")
				.setDescriptionLocalizations({ ja: "メッセージの前に送信者の名前を読み上げる" }),
		)
		.addBooleanOption((o) =>
			o
				.setName("announce")
				.setNameLocalizations({ ja: "入退室読み上げ" })
				.setDescription("Announce members joining and leaving the voice channel")
				.setDescriptionLocalizations({ ja: "ボイスチャンネルへの入室・退室を読み上げる" }),
		)
		.addIntegerOption((o) =>
			o
				.setName("max_length")
				.setNameLocalizations({ ja: "最大文字数" })
				.setDescription("Longer messages are cut off")
				.setDescriptionLocalizations({ ja: "これより長いメッセージは途中で省略する" })
				.setMinValue(MAX_LENGTH_BOUNDS.min)
				.setMaxValue(MAX_LENGTH_BOUNDS.max),
		)
		.toJSON(),
	new SlashCommandBuilder()
		.setName("dict")
		.setNameLocalizations({ ja: "辞書" })
		.setDescription("Edit this server's reading dictionary")
		.setDescriptionLocalizations({ ja: "このサーバーの読み上げ辞書を編集します" })
		.setContexts(0)
		.addSubcommand((sub) =>
			sub
				.setName("add")
				.setNameLocalizations({ ja: "登録" })
				.setDescription("Add a word, or change its reading")
				.setDescriptionLocalizations({ ja: "語を登録、または読みを変更します" })
				.addStringOption((o) => wordOption(o).setAutocomplete(false))
				.addStringOption((o) =>
					o
						.setName("reading")
						.setNameLocalizations({ ja: "読み" })
						.setDescription("In hiragana or katakana")
						.setDescriptionLocalizations({ ja: "ひらがなかカタカナで" })
						.setRequired(true)
						.setMaxLength(DICT_LIMITS.readingLength),
				),
		)
		.addSubcommand((sub) =>
			sub
				.setName("remove")
				.setNameLocalizations({ ja: "削除" })
				.setDescription("Remove a word")
				.setDescriptionLocalizations({ ja: "語を削除します" })
				.addStringOption(wordOption),
		)
		.addSubcommand((sub) =>
			sub
				.setName("move")
				.setNameLocalizations({ ja: "移動" })
				.setDescription("Change a word's priority (position 1 wins overlaps)")
				.setDescriptionLocalizations({ ja: "語の優先順位を変えます（1番目が最優先）" })
				.addStringOption(wordOption)
				.addIntegerOption((o) =>
					o
						.setName("position")
						.setNameLocalizations({ ja: "順位" })
						.setDescription("New position, 1 = highest priority")
						.setDescriptionLocalizations({ ja: "新しい順位（1が最優先）" })
						.setRequired(true)
						.setMinValue(1),
				),
		)
		.addSubcommand((sub) =>
			sub
				.setName("list")
				.setNameLocalizations({ ja: "一覧" })
				.setDescription("Show the dictionary in priority order")
				.setDescriptionLocalizations({ ja: "辞書を優先順に表示します" })
				.addIntegerOption((o) =>
					o
						.setName("page")
						.setNameLocalizations({ ja: "ページ" })
						.setDescription("Page number")
						.setDescriptionLocalizations({ ja: "ページ番号" })
						.setMinValue(1),
				),
		)
		.toJSON(),
];

/** The dictionary word option; autocompletes from existing entries except in `add`. */
function wordOption(option: SlashCommandStringOption) {
	return option
		.setName("word")
		.setNameLocalizations({ ja: "語" })
		.setDescription("The word as written in messages")
		.setDescriptionLocalizations({ ja: "メッセージ中の表記" })
		.setRequired(true)
		.setMaxLength(DICT_LIMITS.wordLength)
		.setAutocomplete(true);
}
