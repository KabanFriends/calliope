import { describe, expect, test } from "bun:test";
import type { VoiceOption } from "./voice.ts";
import { chooseVoice, findVoiceOption, searchVoices, voiceKey, voiceLabel } from "./voice-options.ts";

const options: VoiceOption[] = [
	{ provider: "aquestalk", preset: "f1" },
	{ provider: "aquestalk", preset: "m1" },
	{ provider: "voicevox", styleId: 3, speaker: "ずんだもん", style: "ノーマル" },
	{ provider: "voicevox", styleId: 1, speaker: "ずんだもん", style: "あまあま" },
	{ provider: "voicevox", styleId: 2, speaker: "四国めたん", style: "ノーマル" },
];

describe("voice options", () => {
	test("keys and labels", () => {
		expect(options.map(voiceKey)).toEqual(["aquestalk:f1", "aquestalk:m1", "voicevox:3", "voicevox:1", "voicevox:2"]);
		expect(voiceLabel(options[2] as VoiceOption)).toBe("ずんだもん（ノーマル）");
		expect(findVoiceOption(options, "voicevox:2")).toBe(options[4]);
		expect(findVoiceOption(options, "ずんだもん")).toBeUndefined();
	});

	test("AquesTalk1 presets go by AQUEST's names", () => {
		expect(options.slice(0, 2).map(voiceLabel)).toEqual(["ゆっくり（女声1）", "ゆっくり（男声1）"]);
	});

	test("search ignores kana type, width and case", () => {
		expect(searchVoices(options, "ズンダ", 25).map(voiceKey)).toEqual(["voicevox:3", "voicevox:1"]);
		expect(searchVoices(options, "ノーマル", 25)).toHaveLength(2);
		expect(searchVoices(options, "ＡＱＵＥＳ", 25)).toHaveLength(2);
		expect(searchVoices(options, "ゆっくり m1", 25).map(voiceKey)).toEqual(["aquestalk:m1"]);
		expect(searchVoices(options, "男声", 25).map(voiceKey)).toEqual(["aquestalk:m1"]);
		expect(searchVoices(options, "", 3)).toHaveLength(3);
	});

	test("same-provider settings carry over, others reset", () => {
		const tuned = { provider: "voicevox", styleId: 3, speed: 1.3, pitch: 0.05, intonation: 1.2, volume: 0.8 } as const;
		expect(chooseVoice(options[4] as VoiceOption, tuned)).toEqual({ ...tuned, styleId: 2 });
		expect(chooseVoice(options[0] as VoiceOption, tuned)).toEqual({ provider: "aquestalk", preset: "f1", speed: 100 });
		expect(chooseVoice(options[1] as VoiceOption, { provider: "aquestalk", preset: "f1", speed: 150 })).toEqual({
			provider: "aquestalk",
			preset: "m1",
			speed: 150,
		});
	});
});
