// The About button under /settings and the credits it shows.
import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	Colors,
	EmbedBuilder,
	escapeMarkdown,
	MessageFlags,
} from "discord.js";
import type { Catalog } from "../i18n/index.ts";
import type { VoiceOption } from "../speech/voice.ts";

export const ABOUT_BUTTON = "about";
const REPOSITORY = "https://github.com/kabanfriends/calliope";
const MECARI = "https://github.com/google/mecari";
const FIELD_LIMIT = 1024;

/** What the installed voices oblige us to credit. */
export type Credits = { aquestalk: boolean; voicevox: string[] };

/**
 * One credit per installed VOICEVOX character, in the wording its terms ask for. `terms` is the downloader's
 * models/TERMS.txt: one `## <character>` section each, quoting the credit as 「VOICEVOX:…」 (some add the voice
 * actor). A character without a section gets the plain `VOICEVOX:<name>`.
 */
export function credits(voices: readonly VoiceOption[], terms: string | undefined): Credits {
	const quoted = new Map<string, string>();
	for (const section of terms?.split(/^## /m).slice(1) ?? []) {
		const name = section.slice(0, section.indexOf("\n")).trim();
		const credit = /「(VOICEVOX[^」]*)」/.exec(section)?.[1];
		if (credit) quoted.set(name, credit);
	}
	const speakers = new Set(voices.flatMap((v) => (v.provider === "voicevox" ? [v.speaker] : [])));
	return {
		aquestalk: voices.some((v) => v.provider === "aquestalk"),
		voicevox: [...speakers].map((s) => quoted.get(s) ?? `VOICEVOX:${s}`),
	};
}

export function aboutButton(tr: Catalog) {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(ABOUT_BUTTON)
			.setEmoji("ℹ️")
			.setLabel(tr.about.button)
			.setStyle(ButtonStyle.Secondary),
	);
}

export async function about(interaction: ButtonInteraction<"cached">, tr: Catalog, credits: Credits) {
	const embed = new EmbedBuilder()
		.setColor(Colors.Gold)
		.setTitle(tr.about.title)
		.setURL(REPOSITORY)
		.setDescription(tr.about.description);
	if (credits.aquestalk) embed.addFields({ name: "AquesTalk", value: tr.about.aquestalk });
	chunk(
		credits.voicevox.map((c) => escapeMarkdown(c)),
		tr.about.separator,
	).forEach((value, i) => {
		embed.addFields({ name: i === 0 ? "VOICEVOX" : "​", value });
	});
	embed.addFields({ name: tr.about.pronunciation, value: tr.about.mecari(MECARI) });
	await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

/** Joins the items into as few field values as fit Discord's limit, never splitting an item. */
export function chunk(items: readonly string[], separator: string, limit = FIELD_LIMIT): string[] {
	const values: string[] = [];
	for (const item of items) {
		const last = values.at(-1);
		if (last !== undefined && last.length + separator.length + item.length <= limit)
			values[values.length - 1] = last + separator + item;
		else values.push(item);
	}
	return values;
}
