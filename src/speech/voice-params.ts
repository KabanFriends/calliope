import type { AquesTalkVoice, Provider, Voice, VoicevoxVoice } from "./voice.ts";

/**
 * User-facing voice parameters. Every value is an integer shown to users as-is (percent, or pitch in hundredths), so
 * slash-command options stay integers and replies match what was typed. Each provider supports its own subset.
 */
export const VOICE_PARAMS = ["speed", "pitch", "intonation", "volume"] as const;
export type VoiceParam = (typeof VOICE_PARAMS)[number];

type Spec<V> = { min: number; max: number; get(voice: V): number; set(voice: V, value: number): V };
type ProviderSpecs = { [P in Provider]: Partial<Record<VoiceParam, Spec<Extract<Voice, { provider: P }>>>> };

const hundredths = <K extends "speed" | "pitch" | "intonation" | "volume">(key: K, min: number, max: number) => ({
	min,
	max,
	get: (v: VoicevoxVoice) => Math.round(v[key] * 100),
	set: (v: VoicevoxVoice, value: number) => ({ ...v, [key]: value / 100 }),
});

const SPECS: ProviderSpecs = {
	aquestalk: {
		speed: {
			min: 50,
			max: 300,
			get: (v: AquesTalkVoice) => v.speed,
			set: (v: AquesTalkVoice, speed: number) => ({ ...v, speed }),
		},
	},
	voicevox: {
		speed: hundredths("speed", 50, 200),
		pitch: hundredths("pitch", -15, 15),
		intonation: hundredths("intonation", 0, 200),
		volume: hundredths("volume", 0, 200),
	},
};

/** Widest range across providers; the slash-command options use these bounds. */
export const PARAM_BOUNDS: Record<VoiceParam, { min: number; max: number }> = Object.fromEntries(
	VOICE_PARAMS.map((param) => {
		const specs = Object.values(SPECS).flatMap((s) => (s[param] ? [s[param]] : []));
		return [param, { min: Math.min(...specs.map((s) => s.min)), max: Math.max(...specs.map((s) => s.max)) }];
	}),
) as Record<VoiceParam, { min: number; max: number }>;

function specOf(provider: Provider, param: VoiceParam): Spec<Voice> | undefined {
	return SPECS[provider][param] as Spec<Voice> | undefined;
}

/** The parameters this voice supports, with current values, in `VOICE_PARAMS` order. */
export function voiceParams(voice: Voice): { param: VoiceParam; value: number; min: number; max: number }[] {
	return VOICE_PARAMS.flatMap((param) => {
		const spec = specOf(voice.provider, param);
		return spec ? [{ param, value: spec.get(voice), min: spec.min, max: spec.max }] : [];
	});
}

export type ParamError =
	| { kind: "unsupported"; param: VoiceParam }
	| { kind: "outOfRange"; param: VoiceParam; min: number; max: number };

/** Applies every change, or none: the first unsupported or out-of-range parameter is returned as an error. */
export function setVoiceParams(
	voice: Voice,
	changes: Partial<Record<VoiceParam, number>>,
): { voice: Voice } | { error: ParamError } {
	let next = voice;
	for (const param of VOICE_PARAMS) {
		const value = changes[param];
		if (value === undefined) continue;
		const spec = specOf(voice.provider, param);
		if (!spec) return { error: { kind: "unsupported", param } };
		if (value < spec.min || value > spec.max)
			return { error: { kind: "outOfRange", param, min: spec.min, max: spec.max } };
		next = spec.set(next, value);
	}
	return { voice: next };
}
