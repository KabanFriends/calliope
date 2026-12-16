// /voicesettings, /settings and /dict: commands that only read and write the store.
import {
	ActionRowBuilder,
	type AutocompleteInteraction,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	type ChatInputCommandInteraction,
	Colors,
	EmbedBuilder,
	escapeMarkdown,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";
import type { GuildSettings, Store } from "../db/store.ts";
import { type Catalog, catalogs, type Language } from "../i18n/index.ts";
import type { Voice, VoiceOption } from "../speech/voice.ts";
import { optionOf, voiceKey, voiceLabel } from "../speech/voice-options.ts";
import { setVoiceParams, VOICE_PARAMS, type VoiceParam, voiceParams } from "../speech/voice-params.ts";
import { normalizeForMatch, parseReading } from "../text/dictionary.ts";
import { aboutButton } from "./about.ts";
import { DICT_LIMITS, MAX_CHOICES } from "./commands.ts";

type Command = ChatInputCommandInteraction<"cached">;
const ephemeral = { flags: MessageFlags.Ephemeral } as const;
const DICT_PAGE_SIZE = 20;

export type SettingsContext = {
	store: Store;
	voices: readonly VoiceOption[];
	/** The caller's voice, assigning a random one if they have none. */
	voiceFor(userId: string): Voice;
};

export async function voiceSettings(interaction: Command, tr: Catalog, ctx: SettingsContext) {
	const userId = interaction.user.id;
	// A stored voice that is not installed right now is still the one to edit.
	const current = ctx.store.voice(userId) ?? ctx.voiceFor(userId);
	const option = optionOf(ctx.voices, current);
	const label = option ? voiceLabel(option) : voiceKey(current);
	const changes: Partial<Record<VoiceParam, number>> = {};
	for (const param of VOICE_PARAMS) {
		const value = interaction.options.getInteger(param);
		if (value !== null) changes[param] = value;
	}

	const result = setVoiceParams(current, changes);
	if ("error" in result) {
		const { error } = result;
		const name = tr.voicesettings.params[error.param];
		const content =
			error.kind === "unsupported"
				? tr.voicesettings.unsupported(label, name)
				: tr.voicesettings.outOfRange(name, error.min, error.max);
		return void (await interaction.reply({ content, ...ephemeral }));
	}
	if (Object.keys(changes).length > 0) ctx.store.setVoice(userId, result.voice);
	const fields = voiceParams(result.voice).map(({ param, value, min, max }) => ({
		name: tr.voicesettings.params[param],
		value: `**${value}${tr.voicesettings.format[param]}** (${min}〜${max})`,
		inline: true,
	}));
	await interaction.reply({
		embeds: [new EmbedBuilder().setColor(Colors.Gold).setTitle(tr.voicesettings.title(label)).addFields(fields)],
		...ephemeral,
	});
}

export async function serverSettings(interaction: Command, store: Store) {
	const patch: Partial<GuildSettings> = {};
	const language = interaction.options.getString("language");
	if (language !== null) patch.language = language as Language;
	const readUsername = interaction.options.getBoolean("read_username");
	if (readUsername !== null) patch.readUsername = readUsername;
	const announce = interaction.options.getBoolean("announce");
	if (announce !== null) patch.announceVoiceState = announce;
	const maxLength = interaction.options.getInteger("max_length");
	if (maxLength !== null) patch.maxLength = maxLength;

	const changed = Object.keys(patch).length > 0;
	// Anyone may look; changing takes Manage Server.
	if (changed && !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
		const tr = catalogs[store.guildSettings(interaction.guildId).language].settings;
		return void (await interaction.reply({ content: tr.noPermission, ...ephemeral }));
	}
	const settings = changed
		? store.updateGuildSettings(interaction.guildId, patch)
		: store.guildSettings(interaction.guildId);
	// Replies in the language just chosen.
	const catalog = catalogs[settings.language];
	const tr = catalog.settings;
	const onOff = (value: boolean) => (value ? `✅ ${tr.on}` : `❌ ${tr.off}`);
	const embed = new EmbedBuilder()
		.setColor(Colors.Gold)
		.setTitle(changed ? tr.updated : tr.title)
		.addFields(
			{ name: tr.language, value: settings.language === "ja" ? "日本語" : "English" },
			{ name: tr.readUsername, value: onOff(settings.readUsername) },
			{ name: tr.announceVoiceState, value: onOff(settings.announceVoiceState) },
			{ name: tr.maxLength, value: String(settings.maxLength) },
		);
	// A change affects everyone, so it is shown to everyone; merely looking is private.
	await interaction.reply({ embeds: [embed], components: [aboutButton(catalog)], ...(changed ? {} : ephemeral) });
}

export async function dictionary(interaction: Command, tr: Catalog, store: Store) {
	const guildId = interaction.guildId;
	const t = tr.dict;
	const sub = interaction.options.getSubcommand(true);
	if (sub === "list") return dictionaryList(interaction, tr, store);

	const word = normalizeForMatch(interaction.options.getString("word", true).trim());
	const shown = `**${escapeMarkdown(word)}**`;
	if (word.length === 0 || word.length > DICT_LIMITS.wordLength)
		return void (await interaction.reply({ content: t.invalidWord(DICT_LIMITS.wordLength), ...ephemeral }));
	const entries = store.dictionary(guildId);
	const index = entries.findIndex((e) => e.surface === word);

	switch (sub) {
		case "add": {
			const reading = parseReading(interaction.options.getString("reading", true));
			if (!reading) return void (await interaction.reply({ content: t.invalidReading, ...ephemeral }));
			if (index === -1 && entries.length >= DICT_LIMITS.entries)
				return void (await interaction.reply({ content: t.full(DICT_LIMITS.entries), ...ephemeral }));
			const position = store.putDictionaryEntry(guildId, word, reading) + 1;
			const embed = new EmbedBuilder()
				.setColor(Colors.Gold)
				.setTitle(index === -1 ? t.added : t.updated)
				.addFields(
					{ name: t.word, value: escapeMarkdown(word), inline: true },
					{ name: t.reading, value: reading, inline: true },
					{ name: t.priority, value: `${position} / ${entries.length + (index === -1 ? 1 : 0)}`, inline: true },
				);
			return void (await interaction.reply({ embeds: [embed] }));
		}
		case "remove":
			if (!store.removeDictionaryEntry(guildId, word))
				return void (await interaction.reply({ content: t.notFound(shown), ...ephemeral }));
			return void (await interaction.reply({
				embeds: [
					new EmbedBuilder()
						.setColor(Colors.Gold)
						.setTitle(t.removed)
						.addFields({ name: t.word, value: escapeMarkdown(word) }),
				],
			}));
		case "move": {
			if (index === -1) return void (await interaction.reply({ content: t.notFound(shown), ...ephemeral }));
			const position = Math.min(interaction.options.getInteger("position", true), entries.length);
			store.moveDictionaryEntry(guildId, word, position - 1);
			return void (await interaction.reply({ content: t.moved(shown, position) }));
		}
	}
}

async function dictionaryList(interaction: Command, tr: Catalog, store: Store) {
	const page = interaction.options.getInteger("page") ?? 1;
	await interaction.reply({ ...dictionaryPage(interaction.guildId, tr, store, page), ...ephemeral });
}

/** Prefix of the custom ID on /dict list's page buttons; the target page follows it. */
export const DICT_PAGE_BUTTON = "dict-page:";

/** Turns the page of a /dict list message, re-reading the dictionary so edits since then show up. */
export async function dictionaryPageButton(interaction: ButtonInteraction<"cached">, tr: Catalog, store: Store) {
	const page = Number.parseInt(interaction.customId.slice(DICT_PAGE_BUTTON.length), 10) || 1;
	await interaction.update(dictionaryPage(interaction.guildId, tr, store, page));
}

/** One page of the dictionary in priority order (clamped to the last page), with ◀ ▶ buttons if there are several. */
function dictionaryPage(guildId: string, tr: Catalog, store: Store, requested: number) {
	const entries = store.dictionary(guildId);
	if (entries.length === 0) return { content: tr.dict.empty, embeds: [], components: [] };
	const pages = Math.ceil(entries.length / DICT_PAGE_SIZE);
	const page = Math.max(1, Math.min(requested, pages));
	const start = (page - 1) * DICT_PAGE_SIZE;
	const lines = entries
		.slice(start, start + DICT_PAGE_SIZE)
		.map((e, i) => `\`${start + i + 1}.\` ${escapeMarkdown(e.surface)} → ${e.reading}`);
	const embed = new EmbedBuilder()
		.setColor(Colors.Gold)
		.setTitle(tr.dict.title)
		.setDescription(lines.join("\n"))
		.setFooter({ text: tr.dict.page(page, pages, entries.length) });
	const button = (emoji: string, label: string, target: number) =>
		new ButtonBuilder()
			.setCustomId(`${DICT_PAGE_BUTTON}${target}`)
			.setEmoji(emoji)
			.setLabel(label)
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(target < 1 || target > pages);
	const components =
		pages > 1
			? [
					new ActionRowBuilder<ButtonBuilder>().addComponents(
						button("◀️", tr.dict.previous, page - 1),
						button("▶️", tr.dict.next, page + 1),
					),
				]
			: [];
	return { content: "", embeds: [embed], components };
}

/** Suggests existing entries for the `word` option of /dict remove and /dict move, in priority order. */
export async function dictionaryAutocomplete(interaction: AutocompleteInteraction<"cached">, store: Store) {
	const query = normalizeForMatch(interaction.options.getFocused().trim());
	const choices = store
		.dictionary(interaction.guildId)
		.map((e, i) => ({ ...e, position: i + 1 }))
		.filter((e) => e.surface.includes(query))
		.slice(0, MAX_CHOICES)
		.map((e) => ({ name: `${e.position}. ${e.surface} → ${e.reading}`.slice(0, 100), value: e.surface }));
	await interaction.respond(choices);
}
