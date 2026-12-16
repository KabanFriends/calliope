import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { type Voice, voiceSchema } from "../speech/voice.ts";
import { type DictionaryEntry, normalizeForMatch } from "../text/dictionary.ts";
import { dictionaryEntries, GUILD_DEFAULTS, guildSettings, userVoices } from "./schema.ts";

export type GuildSettings = Omit<typeof guildSettings.$inferSelect, "guildId">;
const MIGRATIONS = resolve(import.meta.dir, "../../drizzle");

/** Opens (creating if needed) and migrates the database. Pass ":memory:" for tests. */
export function openStore(path: string) {
	if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
	const sqlite = new Database(path, { create: true, strict: true });
	sqlite.run("PRAGMA journal_mode = WAL");
	const db = drizzle(sqlite);
	migrate(db, { migrationsFolder: MIGRATIONS });

	const entriesOf = (guildId: string) =>
		db
			.select()
			.from(dictionaryEntries)
			.where(eq(dictionaryEntries.guildId, guildId))
			.orderBy(asc(dictionaryEntries.position));

	return {
		guildSettings(guildId: string): GuildSettings {
			const row = db.select().from(guildSettings).where(eq(guildSettings.guildId, guildId)).get();
			if (!row) return { ...GUILD_DEFAULTS };
			const { guildId: _, ...settings } = row;
			return settings;
		},

		updateGuildSettings(guildId: string, patch: Partial<GuildSettings>): GuildSettings {
			const row = db
				.insert(guildSettings)
				.values({ guildId, ...patch })
				.onConflictDoUpdate({ target: guildSettings.guildId, set: patch })
				.returning()
				.get();
			const { guildId: _, ...settings } = row;
			return settings;
		},

		/** The user's stored voice, or undefined if none is stored or it no longer validates. */
		voice(userId: string): Voice | undefined {
			const row = db.select().from(userVoices).where(eq(userVoices.userId, userId)).get();
			if (!row) return undefined;
			const parsed = voiceSchema.safeParse(JSON.parse(row.voice));
			return parsed.success ? parsed.data : undefined;
		},

		setVoice(userId: string, voice: Voice) {
			const json = JSON.stringify(voiceSchema.parse(voice));
			db.insert(userVoices)
				.values({ userId, voice: json })
				.onConflictDoUpdate({ target: userVoices.userId, set: { voice: json } })
				.run();
		},

		/** In priority order. */
		dictionary(guildId: string): DictionaryEntry[] {
			return entriesOf(guildId)
				.all()
				.map(({ surface, reading }) => ({ surface, reading }));
		},

		/** Adds at the lowest priority, or updates the reading in place if the surface exists. Returns its 0-based index. */
		putDictionaryEntry(guildId: string, surface: string, reading: string): number {
			const key = normalizeForMatch(surface);
			return db.transaction((tx) => {
				const existing = tx
					.select()
					.from(dictionaryEntries)
					.where(and(eq(dictionaryEntries.guildId, guildId), eq(dictionaryEntries.surface, key)))
					.get();
				if (existing) {
					tx.update(dictionaryEntries).set({ reading }).where(eq(dictionaryEntries.id, existing.id)).run();
					return existing.position;
				}
				const { count } = tx
					.select({ count: sql<number>`count(*)` })
					.from(dictionaryEntries)
					.where(eq(dictionaryEntries.guildId, guildId))
					.get() ?? { count: 0 };
				tx.insert(dictionaryEntries).values({ guildId, surface: key, reading, position: count }).run();
				return count;
			});
		},

		/** Returns whether the entry existed. */
		removeDictionaryEntry(guildId: string, surface: string): boolean {
			const key = normalizeForMatch(surface);
			return db.transaction((tx) => {
				const removed = tx
					.delete(dictionaryEntries)
					.where(and(eq(dictionaryEntries.guildId, guildId), eq(dictionaryEntries.surface, key)))
					.returning()
					.get();
				if (!removed) return false;
				tx.update(dictionaryEntries)
					.set({ position: sql`${dictionaryEntries.position} - 1` })
					.where(and(eq(dictionaryEntries.guildId, guildId), gt(dictionaryEntries.position, removed.position)))
					.run();
				return true;
			});
		},

		/** Moves an entry to a 0-based priority index (clamped). Returns false if the surface is not in the dictionary. */
		moveDictionaryEntry(guildId: string, surface: string, index: number): boolean {
			const key = normalizeForMatch(surface);
			return db.transaction((tx) => {
				const rows = tx
					.select()
					.from(dictionaryEntries)
					.where(eq(dictionaryEntries.guildId, guildId))
					.orderBy(asc(dictionaryEntries.position))
					.all();
				const from = rows.findIndex((r) => r.surface === key);
				const [moved] = from === -1 ? [] : rows.splice(from, 1);
				if (!moved) return false;
				rows.splice(Math.max(0, Math.min(index, rows.length)), 0, moved);
				// Positions are unique per guild only by convention (no index), so rewriting them one by one is safe.
				for (const [position, row] of rows.entries()) {
					if (row.position !== position) {
						tx.update(dictionaryEntries).set({ position }).where(eq(dictionaryEntries.id, row.id)).run();
					}
				}
				return true;
			});
		},

		close() {
			sqlite.close();
		},
	};
}

export type Store = ReturnType<typeof openStore>;
