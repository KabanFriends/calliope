import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** Settings of a guild that never changed any; also the column defaults. */
export const GUILD_DEFAULTS = {
	language: "ja",
	readUsername: false,
	announceVoiceState: true,
	/** Messages longer than this many characters are cut (after normalization). */
	maxLength: 100,
} as const;

export const guildSettings = sqliteTable("guild_settings", {
	guildId: text("guild_id").primaryKey(),
	language: text("language", { enum: ["ja", "en"] })
		.notNull()
		.default(GUILD_DEFAULTS.language),
	readUsername: integer("read_username", { mode: "boolean" }).notNull().default(GUILD_DEFAULTS.readUsername),
	announceVoiceState: integer("announce_voice_state", { mode: "boolean" })
		.notNull()
		.default(GUILD_DEFAULTS.announceVoiceState),
	maxLength: integer("max_length").notNull().default(GUILD_DEFAULTS.maxLength),
});

/** Voices are per user, shared across servers. `voice` is JSON validated by `voiceSchema` on load. */
export const userVoices = sqliteTable("user_voices", {
	userId: text("user_id").primaryKey(),
	voice: text("voice").notNull(),
});

export const dictionaryEntries = sqliteTable(
	"dictionary_entries",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		guildId: text("guild_id").notNull(),
		/** Stored normalized (`normalizeForMatch`), so equivalent spellings are one entry. */
		surface: text("surface").notNull(),
		/** Katakana (`parseReading`). */
		reading: text("reading").notNull(),
		/** 0-based priority; lower wins overlaps. Contiguous per guild. */
		position: integer("position").notNull(),
	},
	(t) => [uniqueIndex("dictionary_guild_surface").on(t.guildId, t.surface)],
);
