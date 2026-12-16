import { readFileSync } from "node:fs";
import { entersState, joinVoiceChannel, VoiceConnectionStatus } from "@discordjs/voice";
import {
	type AutocompleteInteraction,
	type ChatInputCommandInteraction,
	Client,
	Colors,
	EmbedBuilder,
	Events,
	GatewayIntentBits,
	type GuildMember,
	type Message,
	MessageFlags,
	Partials,
	PermissionFlagsBits,
	type VoiceState,
} from "discord.js";
import type { Config } from "../config.ts";
import type { Store } from "../db/store.ts";
import { type Catalog, catalogs } from "../i18n/index.ts";
import type { Speech } from "../speech/speech.ts";
import { defaultVoice, type Voice } from "../speech/voice.ts";
import { chooseVoice, findVoiceOption, optionOf, searchVoices, voiceKey, voiceLabel } from "../speech/voice-options.ts";
import { readableContent } from "../text/content.ts";
import { applyDictionary } from "../text/dictionary.ts";
import { readLaughter } from "../text/laughter.ts";
import { ABOUT_BUTTON, about, credits } from "./about.ts";
import { COMMANDS, MAX_CHOICES, READABLE_CHANNEL_TYPES } from "./commands.ts";
import { GuildSession } from "./session.ts";
import {
	DICT_PAGE_BUTTON,
	dictionary,
	dictionaryAutocomplete,
	dictionaryPageButton,
	type SettingsContext,
	serverSettings,
	voiceSettings,
} from "./settings.ts";

const SKIP_MESSAGE = "s";
const SKIP_REACTION = "⏩";
const IGNORE_PREFIX = ";";
/** Prefixed to the current voice in /setvoice suggestions. */
const CURRENT_MARK = "✅";
/** ずんだもん ノーマル. */
const BOT_VOICEVOX_STYLE = 3;

export async function startBot(config: Config, store: Store, speech: Speech): Promise<() => Promise<void>> {
	const client = new Client({
		intents: [
			GatewayIntentBits.Guilds,
			GatewayIntentBits.GuildVoiceStates,
			GatewayIntentBits.GuildMessages,
			GatewayIntentBits.MessageContent,
			GatewayIntentBits.GuildMessageReactions,
		],
		// ⏩ on a message the cache no longer holds still carries its ID.
		partials: [Partials.Message, Partials.Reaction, Partials.User],
	});
	const sessions = new Map<string, GuildSession>();
	const t = (guildId: string): Catalog => catalogs[store.guildSettings(guildId).language];

	/** The user's voice, assigning and persisting a random one the first time. */
	const voiceFor = (userId: string): Voice => {
		const stored = store.voice(userId);
		if (stored && speech.isInstalled(stored)) return stored;
		const options = speech.voices;
		const option = options[Math.floor(Math.random() * options.length)];
		// loadConfig rejects a setup with no provider, so this cannot happen.
		if (!option) throw new Error("no voices installed");
		const voice = defaultVoice(option);
		// A stored voice that is merely uninstalled right now stays the user's choice.
		if (!stored) store.setVoice(userId, voice);
		return voice;
	};

	/** The bot's own voice (for its announcements): ずんだもん ノーマル, or AquesTalk1 f1 without VOICEVOX. */
	const botVoice: Voice = defaultVoice(
		speech.voices.find((v) => v.provider === "voicevox" && v.styleId === BOT_VOICEVOX_STYLE) ?? {
			provider: "aquestalk",
			preset: "f1",
		},
	);

	const termsFile = config.voicevox?.termsFile;
	const botCredits = credits(speech.voices, termsFile ? readFileSync(termsFile, "utf8") : undefined);

	const settingsContext: SettingsContext = { store, voices: speech.voices, voiceFor };

	const speak = (session: GuildSession, voice: Voice, text: string, messageId?: string) => {
		// After the dictionary, so a server can register its own reading for e.g. `w杯` or `www`.
		const spoken = readLaughter(applyDictionary(text, store.dictionary(session.guildId)));
		if (!spoken.trim()) return;
		session.enqueue({ text: spoken, voice, ...(messageId ? { messageId } : {}) });
	};

	const embed = (title: string) => new EmbedBuilder().setColor(Colors.Gold).setTitle(title);

	async function join(interaction: ChatInputCommandInteraction<"cached">) {
		const tr = t(interaction.guildId);
		const voice = interaction.member.voice.channel;
		if (!voice) {
			await interaction.reply({ content: tr.errors.notInVoice, flags: MessageFlags.Ephemeral });
			return;
		}
		if (!voice.joinable || !voice.isVoiceBased() || !("speakable" in voice) || !voice.speakable) {
			await interaction.reply({ content: tr.errors.cannotJoin(voice.toString()), flags: MessageFlags.Ephemeral });
			return;
		}
		const text = interaction.options.getChannel("channel", false, [...READABLE_CHANNEL_TYPES]) ?? voice;
		const me = interaction.guild.members.me;
		if (!me || !text.permissionsFor(me).has(PermissionFlagsBits.ViewChannel)) {
			await interaction.reply({ content: tr.errors.cannotRead(text.toString()), flags: MessageFlags.Ephemeral });
			return;
		}
		await interaction.deferReply();
		sessions.get(interaction.guildId)?.destroy("rejoining via /join");
		const connection = joinVoiceChannel({
			channelId: voice.id,
			guildId: interaction.guildId,
			adapterCreator: interaction.guild.voiceAdapterCreator,
			selfDeaf: true,
		});
		try {
			await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
		} catch (error) {
			connection.destroy();
			throw error;
		}
		const session = new GuildSession(interaction.guildId, voice.id, text.id, connection, speech, () => {
			if (sessions.get(interaction.guildId) === session) sessions.delete(interaction.guildId);
		});
		sessions.set(interaction.guildId, session);
		speak(session, botVoice, tr.speech.connected);
		await interaction.editReply({
			embeds: [
				embed(tr.join.title)
					.addFields(
						{ name: `🔊 ${tr.join.voiceChannel}`, value: voice.toString(), inline: true },
						{ name: `💬 ${tr.join.textChannel}`, value: text.toString(), inline: true },
					)
					.setFooter({ text: tr.join.hint }),
			],
		});
	}

	async function onCommand(interaction: ChatInputCommandInteraction<"cached">) {
		const tr = t(interaction.guildId);
		const session = sessions.get(interaction.guildId);
		switch (interaction.commandName) {
			case "join":
				return join(interaction);
			case "leave":
			case "disconnect":
				if (!session)
					return void (await interaction.reply({ content: tr.errors.notConnected, flags: MessageFlags.Ephemeral }));
				session.destroy(`/${interaction.commandName} by ${interaction.user.id}`);
				return void (await interaction.reply({ embeds: [embed(tr.leave.title)] }));
			case "setvoice": {
				const option = findVoiceOption(speech.voices, interaction.options.getString("voice", true));
				if (!option)
					return void (await interaction.reply({ content: tr.errors.unknownVoice, flags: MessageFlags.Ephemeral }));
				store.setVoice(interaction.user.id, chooseVoice(option, store.voice(interaction.user.id)));
				return void (await interaction.reply({
					content: tr.setvoice.done(voiceLabel(option)),
					flags: MessageFlags.Ephemeral,
				}));
			}
			case "skip":
				if (!session)
					return void (await interaction.reply({ content: tr.errors.notConnected, flags: MessageFlags.Ephemeral }));
				session.skipAll();
				return void (await interaction.reply({ content: tr.skip.done, flags: MessageFlags.Ephemeral }));
			case "voicesettings":
				return voiceSettings(interaction, tr, settingsContext);
			case "settings":
				return serverSettings(interaction, store);
			case "dict":
				return dictionary(interaction, tr, store);
		}
	}

	/**
	 * Suggests voices for /setvoice. The user's current voice is marked ✅ wherever it appears, and comes first when
	 * nothing is typed yet.
	 */
	async function voiceAutocomplete(interaction: AutocompleteInteraction) {
		const query = interaction.options.getFocused();
		const current = store.voice(interaction.user.id);
		const currentOption = current ? optionOf(speech.voices, current) : undefined;
		const matches = searchVoices(speech.voices, query, MAX_CHOICES);
		const ordered =
			currentOption && !query
				? [currentOption, ...matches.filter((o) => o !== currentOption)].slice(0, MAX_CHOICES)
				: matches;
		await interaction.respond(
			ordered.map((o) => ({
				name: o === currentOption ? `${CURRENT_MARK} ${voiceLabel(o)}` : voiceLabel(o),
				value: voiceKey(o),
			})),
		);
	}

	function onMessage(message: Message) {
		if (!message.inGuild() || message.author.bot || message.system) return;
		const session = sessions.get(message.guildId);
		if (!session || message.channelId !== session.textChannelId) return;
		if (message.content.startsWith(IGNORE_PREFIX)) return;
		if (message.content === SKIP_MESSAGE) return session.skipAll();

		const settings = store.guildSettings(message.guildId);
		const tr = catalogs[settings.language];
		const guild = message.guild;
		let text = readableContent(
			{
				content: message.content,
				attachments: [...message.attachments.values()],
				stickers: message.stickers.map((s) => s.name),
			},
			{
				user: (id) => message.mentions.members?.get(id)?.displayName ?? message.mentions.users.get(id)?.displayName,
				channel: (id) => guild.channels.cache.get(id)?.name,
				role: (id) => guild.roles.cache.get(id)?.name,
			},
		).trim();
		if (!text) return;
		const chars = Array.from(text);
		if (chars.length > settings.maxLength) text = chars.slice(0, settings.maxLength).join("") + tr.speech.truncated;
		if (settings.readUsername) text = `${message.member?.displayName ?? message.author.displayName}、${text}`;
		speak(session, voiceFor(message.author.id), text, message.id);
	}

	function onVoiceState(before: VoiceState, after: VoiceState) {
		const session = sessions.get(after.guild.id);
		if (!session) return;
		if (after.id === client.user?.id) {
			if (!after.channelId) session.destroy("bot was disconnected from the channel");
			else session.voiceChannelId = after.channelId;
			return;
		}
		const member: GuildMember | null = after.member ?? before.member;
		if (!member || member.user.bot || before.channelId === after.channelId) return;
		const settings = store.guildSettings(session.guildId);
		const tr = catalogs[settings.language];
		const joined = after.channelId === session.voiceChannelId;
		const left = before.channelId === session.voiceChannelId;
		if (!joined && !left) return;

		const channel = left ? before.channel : null;
		if (left && channel?.members.every((m) => m.user.bot)) {
			// Everyone left: stop instead of idling in an empty channel.
			session.destroy("no humans left in the channel");
			const text = after.guild.channels.cache.get(session.textChannelId);
			if (text?.isTextBased()) text.send({ embeds: [embed(tr.leave.title)] }).catch(() => {});
			return;
		}
		if (settings.announceVoiceState) {
			speak(
				session,
				voiceFor(member.id),
				joined ? tr.speech.joined(member.displayName) : tr.speech.left(member.displayName),
			);
		}
	}

	client.on(Events.InteractionCreate, async (interaction) => {
		if (interaction.isAutocomplete()) {
			if (!interaction.inCachedGuild()) return;
			const respond =
				interaction.commandName === "dict"
					? dictionaryAutocomplete(interaction, store)
					: voiceAutocomplete(interaction);
			await respond.catch((error) => console.error("autocomplete failed:", error));
			return;
		}
		if (interaction.isButton() && interaction.inCachedGuild()) {
			const tr = t(interaction.guildId);
			const handled =
				interaction.customId === ABOUT_BUTTON
					? about(interaction, tr, botCredits)
					: interaction.customId.startsWith(DICT_PAGE_BUTTON)
						? dictionaryPageButton(interaction, tr, store)
						: undefined;
			await handled?.catch((error) => console.error(`button ${interaction.customId} failed:`, error));
			return;
		}
		if (!interaction.isChatInputCommand() || !interaction.inCachedGuild()) return;
		try {
			await onCommand(interaction);
		} catch (error) {
			console.error(`/${interaction.commandName} failed:`, error);
			const content = t(interaction.guildId).errors.failed;
			if (interaction.deferred || interaction.replied)
				await interaction.editReply({ content, embeds: [] }).catch(() => {});
			else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
		}
	});
	client.on(Events.MessageCreate, (message) => {
		try {
			onMessage(message);
		} catch (error) {
			console.error("reading a message failed:", error);
		}
	});
	client.on(Events.MessageReactionAdd, (reaction, user) => {
		if (user.bot || reaction.emoji.name !== SKIP_REACTION || !reaction.message.guildId) return;
		const session = sessions.get(reaction.message.guildId);
		if (session && session.currentMessageId === reaction.message.id) session.skipAll();
	});
	client.on(Events.MessageDelete, (message) => {
		if (message.guildId) sessions.get(message.guildId)?.forget(message.id);
	});
	client.on(Events.MessageBulkDelete, (messages, channel) => {
		const session = sessions.get(channel.guildId);
		if (session) for (const id of messages.keys()) session.forget(id);
	});
	client.on(Events.VoiceStateUpdate, (before, after) => {
		try {
			onVoiceState(before, after);
		} catch (error) {
			console.error("voice state handling failed:", error);
		}
	});
	client.once(Events.ClientReady, async (ready) => {
		console.log(`Logged in as ${ready.user.tag} in ${ready.guilds.cache.size} guild(s)`);
		if (config.devGuildId) {
			await ready.application.commands.set(COMMANDS, config.devGuildId);
			console.log(`Registered ${COMMANDS.length} commands to guild ${config.devGuildId}`);
		} else {
			await ready.application.commands.set(COMMANDS);
			console.log(`Registered ${COMMANDS.length} global commands`);
		}
	});

	await client.login(config.discordToken);
	return async () => {
		for (const session of sessions.values()) session.destroy("bot shutting down");
		await client.destroy();
	};
}
