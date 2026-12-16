import { z } from "zod";
import { AQUESTALK_PRESETS } from "../providers/aquestalk/library.ts";

/** Per-user voice settings. Each provider has its own parameters; they are never flattened into one set. */
export const voiceSchema = z.discriminatedUnion("provider", [
	z.object({
		provider: z.literal("aquestalk"),
		preset: z.enum(AQUESTALK_PRESETS),
		/** % of normal speed. */
		speed: z.number().int().min(50).max(300).default(100),
	}),
	z.object({
		provider: z.literal("voicevox"),
		styleId: z.number().int().nonnegative(),
		speed: z.number().min(0.5).max(2).default(1),
		pitch: z.number().min(-0.15).max(0.15).default(0),
		intonation: z.number().min(0).max(2).default(1),
		volume: z.number().min(0).max(2).default(1),
	}),
]);

export type Voice = z.infer<typeof voiceSchema>;
export type AquesTalkVoice = Extract<Voice, { provider: "aquestalk" }>;
export type VoicevoxVoice = Extract<Voice, { provider: "voicevox" }>;
export type Provider = Voice["provider"];

/** An installed voice, before any parameters are chosen. */
export type VoiceOption =
	| { provider: "aquestalk"; preset: AquesTalkVoice["preset"] }
	| { provider: "voicevox"; styleId: number; speaker: string; style: string };

/** The option with default parameters, as assigned to users without a configured voice. */
export function defaultVoice(option: VoiceOption): Voice {
	return voiceSchema.parse(
		option.provider === "aquestalk"
			? { provider: "aquestalk", preset: option.preset }
			: { provider: "voicevox", styleId: option.styleId },
	);
}
