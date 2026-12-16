import { describe, expect, test } from "bun:test";
import { voiceSchema } from "./voice.ts";
import { PARAM_BOUNDS, setVoiceParams, voiceParams } from "./voice-params.ts";

const aquestalk = voiceSchema.parse({ provider: "aquestalk", preset: "f1" });
const voicevox = voiceSchema.parse({ provider: "voicevox", styleId: 3 });

describe("voiceParams", () => {
	test("lists only what the provider supports, in display units", () => {
		expect(voiceParams(aquestalk)).toEqual([{ param: "speed", value: 100, min: 50, max: 300 }]);
		expect(voiceParams(voicevox).map(({ param, value }) => [param, value])).toEqual([
			["speed", 100],
			["pitch", 0],
			["intonation", 100],
			["volume", 100],
		]);
	});
});

describe("setVoiceParams", () => {
	test("converts display units to stored values, and the result still validates", () => {
		const result = setVoiceParams(voicevox, { speed: 150, pitch: -5, volume: 80 });
		if (!("voice" in result)) throw new Error("expected success");
		expect(result.voice).toMatchObject({ speed: 1.5, pitch: -0.05, intonation: 1, volume: 0.8 });
		expect(voiceSchema.parse(result.voice)).toEqual(result.voice);
		expect(voiceParams(result.voice).find((p) => p.param === "pitch")?.value).toBe(-5);
	});

	test("rejects parameters the provider lacks", () => {
		expect(setVoiceParams(aquestalk, { pitch: 3 })).toEqual({ error: { kind: "unsupported", param: "pitch" } });
	});

	test("checks the provider's own range, not the widest one", () => {
		expect(setVoiceParams(voicevox, { speed: 250 })).toEqual({
			error: { kind: "outOfRange", param: "speed", min: 50, max: 200 },
		});
		expect(setVoiceParams(aquestalk, { speed: 250 })).toMatchObject({ voice: { speed: 250 } });
	});

	test("applies nothing when any change fails", () => {
		expect(setVoiceParams(voicevox, { speed: 120, pitch: 99 })).toHaveProperty("error");
	});

	test("every in-range value survives the schema", () => {
		for (const voice of [aquestalk, voicevox])
			for (const { param, min, max } of voiceParams(voice))
				for (const value of [min, max]) {
					const result = setVoiceParams(voice, { [param]: value });
					if (!("voice" in result)) throw new Error(`${param}=${value} rejected`);
					expect(voiceSchema.safeParse(result.voice).success).toBe(true);
				}
	});
});

test("command bounds cover every provider", () => {
	expect(PARAM_BOUNDS.speed).toEqual({ min: 50, max: 300 });
	expect(PARAM_BOUNDS.pitch).toEqual({ min: -15, max: 15 });
});
