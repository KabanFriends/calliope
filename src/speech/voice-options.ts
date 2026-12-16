import { toHiragana } from "../pronunciation/mora.ts";
import { AQUESTALK_PRESET_NAMES } from "../providers/aquestalk/library.ts";
import { defaultVoice, type Voice, type VoiceOption } from "./voice.ts";

/** Stable identifier used as a slash-command choice value: `aquestalk:f1`, `voicevox:3`. */
export function voiceKey(option: VoiceOption | Voice): string {
	return option.provider === "aquestalk" ? `aquestalk:${option.preset}` : `voicevox:${option.styleId}`;
}

/** Display name, e.g. 「ずんだもん（ノーマル）」 or 「ゆっくり（女声1）」. Search also matches the key, so `f1` still finds it. */
export function voiceLabel(option: VoiceOption): string {
	return option.provider === "aquestalk"
		? `ゆっくり（${AQUESTALK_PRESET_NAMES[option.preset]}）`
		: `${option.speaker}（${option.style}）`;
}

export function findVoiceOption(options: readonly VoiceOption[], key: string): VoiceOption | undefined {
	return options.find((o) => voiceKey(o) === key);
}

/** The option a stored voice uses, if it is still installed. */
export function optionOf(options: readonly VoiceOption[], voice: Voice): VoiceOption | undefined {
	return findVoiceOption(options, voiceKey(voice));
}

const fold = (s: string) => toHiragana(s.normalize("NFKC").toLowerCase());

/** Options whose label or key contains every word of the query (ignoring width, case and kana type), in list order. */
export function searchVoices(options: readonly VoiceOption[], query: string, limit: number): VoiceOption[] {
	const words = fold(query).split(/\s+/).filter(Boolean);
	return options
		.filter((o) => {
			const haystack = fold(`${voiceLabel(o)} ${voiceKey(o)}`);
			return words.every((w) => haystack.includes(w));
		})
		.slice(0, limit);
}

/**
 * The voice to store when a user picks `option`: same-provider settings (speed, pitch, …) carry over, otherwise the
 * new provider's defaults apply.
 */
export function chooseVoice(option: VoiceOption, current: Voice | undefined): Voice {
	const fresh = defaultVoice(option);
	if (current?.provider === "aquestalk" && fresh.provider === "aquestalk") return { ...current, preset: fresh.preset };
	if (current?.provider === "voicevox" && fresh.provider === "voicevox") return { ...current, styleId: fresh.styleId };
	return fresh;
}
