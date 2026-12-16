import { ChannelType, type RESTPostAPIChatInputApplicationCommandsJSONBody, SlashCommandBuilder } from "discord.js";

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
];
