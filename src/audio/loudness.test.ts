import { expect, test } from "bun:test";
import { integratedLoudness } from "./loudness.ts";

const stereoSine = (amplitude: number, freq: number, seconds: number) => {
	const out = new Int16Array(48_000 * seconds * 2);
	for (let i = 0; i < out.length / 2; i++) {
		const v = Math.round(amplitude * 32767 * Math.sin((2 * Math.PI * freq * i) / 48_000));
		out[i * 2] = v;
		out[i * 2 + 1] = v;
	}
	return out;
};

test("a full-scale 1 kHz sine in one channel measures −3 LUFS, per BS.1770", () => {
	expect(integratedLoudness(stereoSine(1, 1000, 2))).toBeCloseTo(-3.01, 1);
});

test("loudness follows gain in dB", () => {
	expect(integratedLoudness(stereoSine(0.1, 1000, 2))).toBeCloseTo(-23.01, 1);
});

test("silence is gated out entirely", () => {
	expect(integratedLoudness(new Int16Array(48_000 * 2))).toBe(Number.NEGATIVE_INFINITY);
});
