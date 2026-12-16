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
	voicesettings: {
		title: (voice) => `Settings for ${voice}`,
		params: { speed: "Speed", pitch: "Pitch", intonation: "Intonation", volume: "Volume" },
		format: { speed: "%", pitch: "", intonation: "%", volume: "%" },
		unsupported: (voice, param) => `${voice} has no ${param} setting.`,
		outOfRange: (param, min, max) => `${param} must be between ${min} and ${max}.`,
	},
	settings: {
		title: "Server settings",
		updated: "Server settings updated",
		language: "Language",
		readUsername: "Read names",
		announceVoiceState: "Announce joins and leaves",
		maxLength: "Max length",
		on: "On",
		off: "Off",
	},
	dict: {
		added: (word, reading, position) => `Added "${word}" → "${reading}" at position ${position}.`,
		updated: (word, reading, position) => `Changed the reading of "${word}" (position ${position}) to "${reading}".`,
		removed: (word) => `Removed "${word}" from the dictionary.`,
		moved: (word, position) => `Moved "${word}" to position ${position}.`,
		title: "Dictionary",
		empty: "The dictionary is empty. Add words with /dict add.",
		page: (page, pages, total) => `Page ${page} of ${pages} (${total} words) · higher entries win`,
		invalidReading: "Write the reading in hiragana, katakana and ー only.",
		invalidWord: (max) => `Words must be 1 to ${max} characters.`,
		full: (max) => `The dictionary holds at most ${max} words.`,
		notFound: (word) => `"${word}" is not in the dictionary.`,
	},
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
