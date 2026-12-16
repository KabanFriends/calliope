import type { AquesTalkConfig, Config, VoicevoxProviderConfig } from "../config.ts";
import type { Voice, VoiceOption } from "./voice.ts";

export type WorkerInit =
	| { provider: "aquestalk"; mecari: Config["mecari"]; aquestalk: AquesTalkConfig }
	| { provider: "voicevox"; mecari: Config["mecari"]; voicevox: VoicevoxProviderConfig };

export type ToWorker =
	| { type: "init"; init: WorkerInit }
	/** `text` is normalized, dictionary-applied message text; it may span several lines. */
	| { type: "speak"; id: number; text: string; voice: Voice }
	| { type: "cancel"; id: number };

export type FromWorker =
	| { type: "ready"; voices: VoiceOption[]; detail: string }
	| { type: "fatal"; message: string }
	/** One sentence as Discord-ready PCM (48 kHz s16le stereo). */
	| { type: "audio"; id: number; pcm: Int16Array }
	| { type: "done"; id: number }
	| { type: "error"; id: number; message: string };
