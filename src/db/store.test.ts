import { beforeEach, describe, expect, test } from "bun:test";
import { GUILD_DEFAULTS } from "./schema.ts";
import { openStore, type Store } from "./store.ts";

let store: Store;
beforeEach(() => {
	store = openStore(":memory:");
});

describe("guild settings", () => {
	test("defaults until changed", () => {
		expect(store.guildSettings("g")).toEqual({ ...GUILD_DEFAULTS });
		expect(store.updateGuildSettings("g", { readUsername: true })).toEqual({ ...GUILD_DEFAULTS, readUsername: true });
		expect(store.updateGuildSettings("g", { language: "en" }).readUsername).toBe(true);
		expect(store.guildSettings("other")).toEqual({ ...GUILD_DEFAULTS });
	});
});

describe("voices", () => {
	test("round-trip with defaults filled in", () => {
		expect(store.voice("u")).toBeUndefined();
		store.setVoice("u", { provider: "aquestalk", preset: "f1", speed: 120 });
		expect(store.voice("u")).toEqual({ provider: "aquestalk", preset: "f1", speed: 120 });
		store.setVoice("u", { provider: "voicevox", styleId: 3, speed: 1, pitch: 0, intonation: 1, volume: 1 });
		expect(store.voice("u")?.provider).toBe("voicevox");
	});
});

describe("dictionary priority", () => {
	const surfaces = (g = "g") => store.dictionary(g).map((e) => e.surface);

	test("appends at lowest priority and updates in place", () => {
		expect(store.putDictionaryEntry("g", "草", "ワラ")).toBe(0);
		expect(store.putDictionaryEntry("g", "Discord", "ディスコ")).toBe(1);
		expect(store.putDictionaryEntry("g", "ＤＩＳＣＯＲＤ", "ディスコード")).toBe(1);
		expect(store.dictionary("g")).toEqual([
			{ surface: "草", reading: "ワラ" },
			{ surface: "discord", reading: "ディスコード" },
		]);
		expect(store.dictionary("other")).toEqual([]);
	});

	test("move and remove keep positions contiguous", () => {
		for (const s of ["a", "b", "c", "d"]) store.putDictionaryEntry("g", s, "ア");
		expect(store.moveDictionaryEntry("g", "d", 0)).toBe(true);
		expect(surfaces()).toEqual(["d", "a", "b", "c"]);
		expect(store.moveDictionaryEntry("g", "d", 99)).toBe(true);
		expect(surfaces()).toEqual(["a", "b", "c", "d"]);
		expect(store.removeDictionaryEntry("g", "b")).toBe(true);
		expect(store.removeDictionaryEntry("g", "b")).toBe(false);
		expect(store.putDictionaryEntry("g", "e", "エ")).toBe(3);
		expect(surfaces()).toEqual(["a", "c", "d", "e"]);
		expect(store.moveDictionaryEntry("g", "missing", 0)).toBe(false);
	});
});
