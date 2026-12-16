import { describe, expect, test } from "bun:test";
import type { ButtonInteraction, ChatInputCommandInteraction } from "discord.js";
import { openStore } from "../db/store.ts";
import { catalogs } from "../i18n/index.ts";
import { defaultVoice, type VoiceOption } from "../speech/voice.ts";
import { ABOUT_BUTTON } from "./about.ts";
import { DICT_PAGE_BUTTON, dictionary, dictionaryPageButton, serverSettings, voiceSettings } from "./settings.ts";

const GUILD = "g1";
const USER = "u1";

type Reply = {
	content?: string;
	embeds?: { toJSON(): unknown }[];
	components?: { toJSON(): unknown }[];
	flags?: number;
};

/** The page buttons of a reply as [custom ID, disabled] pairs. */
const buttonsOf = (reply: Reply | undefined) =>
	(reply?.components ?? []).flatMap((row) =>
		(row.toJSON() as { components: { custom_id: string; disabled?: boolean }[] }).components.map(
			(b) => [b.custom_id, b.disabled ?? false] as const,
		),
	);

/** Just enough of a slash-command interaction for the handlers, recording what they reply. */
function interaction(options: Record<string, string | number | boolean>, subcommand?: string, manager = true) {
	const replies: Reply[] = [];
	const get = (name: string) => options[name] ?? null;
	const fake = {
		guildId: GUILD,
		user: { id: USER },
		memberPermissions: { has: () => manager },
		options: {
			getString: get,
			getInteger: get,
			getBoolean: get,
			getSubcommand: () => subcommand,
		},
		reply: async (reply: Reply) => void replies.push(reply),
	};
	return { command: fake as unknown as ChatInputCommandInteraction<"cached">, replies };
}

const embedOf = (reply: Reply | undefined) =>
	reply?.embeds?.[0]?.toJSON() as { title?: string; description?: string; fields?: { value: string }[] };
const ja = catalogs.ja;

describe("/dict", () => {
	const run = async (store: ReturnType<typeof openStore>, sub: string, options: Record<string, string | number>) => {
		const { command, replies } = interaction(options, sub);
		await dictionary(command, ja, store);
		return replies[0];
	};

	test("add, update, move, list and remove", async () => {
		const store = openStore(":memory:");
		const added = embedOf(await run(store, "add", { word: "Calliope", reading: "かりおぺ" }));
		expect(added.title).toBe(ja.dict.added);
		expect(added.fields?.map((f) => f.value)).toEqual(["calliope", "カリオペ", "1 / 1"]);
		expect(embedOf(await run(store, "add", { word: "bot", reading: "ボット" })).fields?.[2]?.value).toBe("2 / 2");
		const updated = embedOf(await run(store, "add", { word: "ＣＡＬＬＩＯＰＥ", reading: "カリオペー" }));
		expect(updated.title).toBe(ja.dict.updated);
		expect(updated.fields?.map((f) => f.value)).toEqual(["calliope", "カリオペー", "1 / 2"]);
		expect(store.dictionary(GUILD)).toEqual([
			{ surface: "calliope", reading: "カリオペー" },
			{ surface: "bot", reading: "ボット" },
		]);

		expect((await run(store, "move", { word: "bot", position: 99 }))?.content).toContain("2 番目");
		await run(store, "move", { word: "bot", position: 1 });
		expect(store.dictionary(GUILD).map((e) => e.surface)).toEqual(["bot", "calliope"]);

		const list = await run(store, "list", {});
		expect(list?.flags).toBeDefined();
		expect(embedOf(list).description).toBe("`1.` bot → ボット\n`2.` calliope → カリオペー");

		const removed = embedOf(await run(store, "remove", { word: "bot" }));
		expect(removed.title).toBe(ja.dict.removed);
		expect(removed.fields?.map((f) => f.value)).toEqual(["bot"]);
		expect((await run(store, "remove", { word: "bot" }))?.content).toContain("ありません");
		expect(store.dictionary(GUILD)).toHaveLength(1);
	});

	test("rejects readings that are not kana", async () => {
		const store = openStore(":memory:");
		expect((await run(store, "add", { word: "w", reading: "warai" }))?.content).toBe(ja.dict.invalidReading);
		expect(store.dictionary(GUILD)).toEqual([]);
	});

	test("lists pages of 20 and clamps the page number", async () => {
		const store = openStore(":memory:");
		for (let i = 0; i < 25; i++) store.putDictionaryEntry(GUILD, `w${i}`, "ア");
		const page = embedOf(await run(store, "list", { page: 9 }));
		expect(page.description?.split("\n")).toHaveLength(5);
		expect(page.description?.startsWith("`21.`")).toBe(true);
	});

	test("shows ◀ ▶ buttons only with several pages, and they turn the page in place", async () => {
		const store = openStore(":memory:");
		for (let i = 0; i < 20; i++) store.putDictionaryEntry(GUILD, `w${i}`, "ア");
		expect(buttonsOf(await run(store, "list", {}))).toEqual([]);

		for (let i = 20; i < 45; i++) store.putDictionaryEntry(GUILD, `w${i}`, "ア");
		const first = await run(store, "list", {});
		expect(buttonsOf(first)).toEqual([
			[`${DICT_PAGE_BUTTON}0`, true],
			[`${DICT_PAGE_BUTTON}2`, false],
		]);

		const updates: Reply[] = [];
		const click = {
			guildId: GUILD,
			customId: `${DICT_PAGE_BUTTON}3`,
			update: async (reply: Reply) => void updates.push(reply),
		} as unknown as ButtonInteraction<"cached">;
		await dictionaryPageButton(click, ja, store);
		expect(embedOf(updates[0]).description?.startsWith("`41.`")).toBe(true);
		const row = updates[0]?.components?.[0]?.toJSON() as { components: { label: string }[] } | undefined;
		expect(row?.components.map((b) => b.label)).toEqual([ja.dict.previous, ja.dict.next]);
		expect(buttonsOf(updates[0])).toEqual([
			[`${DICT_PAGE_BUTTON}2`, false],
			[`${DICT_PAGE_BUTTON}4`, true],
		]);
	});
});

describe("/settings", () => {
	test("shows privately, changes publicly in the new language", async () => {
		const store = openStore(":memory:");
		const view = interaction({});
		await serverSettings(view.command, store);
		expect(view.replies[0]?.flags).toBeDefined();
		expect(embedOf(view.replies[0]).title).toBe(ja.settings.title);

		const change = interaction({ language: "en", read_username: true, max_length: 50 });
		await serverSettings(change.command, store);
		expect(change.replies[0]?.flags).toBeUndefined();
		expect(embedOf(change.replies[0]).title).toBe(catalogs.en.settings.updated);
		expect(buttonsOf(view.replies[0])).toEqual([[ABOUT_BUTTON, false]]);
		expect(buttonsOf(change.replies[0])).toEqual([[ABOUT_BUTTON, false]]);
		expect(store.guildSettings(GUILD)).toEqual({
			language: "en",
			readUsername: true,
			announceVoiceState: true,
			maxLength: 50,
		});
	});

	test("lets anyone look, but only Manage Server change anything", async () => {
		const store = openStore(":memory:");
		const view = interaction({}, undefined, false);
		await serverSettings(view.command, store);
		expect(embedOf(view.replies[0]).title).toBe(ja.settings.title);

		const change = interaction({ language: "en" }, undefined, false);
		await serverSettings(change.command, store);
		expect(change.replies[0]).toEqual({ content: ja.settings.noPermission, flags: expect.any(Number) });
		expect(store.guildSettings(GUILD).language).toBe("ja");
	});
});

describe("/voicesettings", () => {
	const zundamon: VoiceOption = { provider: "voicevox", styleId: 3, speaker: "ずんだもん", style: "ノーマル" };
	const context = (store: ReturnType<typeof openStore>) => ({
		store,
		voices: [zundamon],
		voiceFor: () => defaultVoice(zundamon),
	});

	test("changes only the given parameters and shows the result", async () => {
		const store = openStore(":memory:");
		store.setVoice(USER, defaultVoice(zundamon));
		const { command, replies } = interaction({ speed: 130, pitch: -3 });
		await voiceSettings(command, ja, context(store));
		expect(store.voice(USER)).toMatchObject({ speed: 1.3, pitch: -0.03, intonation: 1, volume: 1 });
		const embed = embedOf(replies[0]);
		expect(embed.title).toBe("ずんだもん（ノーマル） の設定");
		expect(embed.fields?.map((f) => f.value.split(" ")[0])).toEqual(["**130%**", "**-3**", "**100%**", "**100%**"]);
	});

	test("refuses parameters AquesTalk lacks without saving anything", async () => {
		const store = openStore(":memory:");
		store.setVoice(USER, { provider: "aquestalk", preset: "f1", speed: 100 });
		const { command, replies } = interaction({ speed: 200, volume: 50 });
		await voiceSettings(command, ja, context(store));
		expect(replies[0]?.content).toBe(ja.voicesettings.unsupported("aquestalk:f1", "音量"));
		expect(store.voice(USER)).toMatchObject({ speed: 100 });
	});
});
