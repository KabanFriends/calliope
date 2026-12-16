import type { Catalog } from "./ja.ts";

export const en: Catalog = {
	join: {
		title: "Connected",
		voiceChannel: "Voice channel",
		textChannel: "Reading from",
		hint: "Messages starting with `;` are not read. Send `s` or react with ⏩ to skip.",
	},
	leave: { title: "Disconnected" },
	setvoice: { done: (voice) => `Your voice is now ${voice}.` },
	skip: { done: "Skipped." },
	errors: {
		notInVoice: "Join a voice channel first.",
		cannotJoin: (channel) => `I don't have permission to connect or speak in ${channel}.`,
		cannotRead: (channel) => `I don't have permission to read ${channel}.`,
		unknownVoice: "Pick a voice from the suggestions.",
		notConnected: "I'm not in a voice channel.",
		failed: "Something went wrong.",
	},
	// The voices are Japanese, so spoken announcements stay Japanese-readable.
	speech: {
		joined: (name) => `${name}さんが入室しました`,
		left: (name) => `${name}さんが退室しました`,
		connected: "接続しました",
		truncated: "、以下略",
	},
};
