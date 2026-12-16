import { describe, expect, test } from "bun:test";
import { parseWav, toDiscordPcm } from "./pcm.ts";

function wav(samples: number[], sampleRate: number): Uint8Array {
	const buf = new ArrayBuffer(44 + samples.length * 2);
	const v = new DataView(buf);
	const ascii = (o: number, s: string) => {
		for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
	};
	ascii(0, "RIFF");
	v.setUint32(4, 36 + samples.length * 2, true);
	ascii(8, "WAVE");
	ascii(12, "fmt ");
	v.setUint32(16, 16, true);
	v.setUint16(20, 1, true);
	v.setUint16(22, 1, true);
	v.setUint32(24, sampleRate, true);
	v.setUint32(28, sampleRate * 2, true);
	v.setUint16(32, 2, true);
	v.setUint16(34, 16, true);
	ascii(36, "data");
	v.setUint32(40, samples.length * 2, true);
	for (const [i, s] of samples.entries()) v.setInt16(44 + i * 2, s, true);
	return new Uint8Array(buf);
}

describe("parseWav", () => {
	test("reads 16-bit mono", () => {
		const { samples, sampleRate } = parseWav(wav([1, -2, 300], 8000));
		expect(sampleRate).toBe(8000);
		expect([...samples]).toEqual([1, -2, 300]);
	});
	test("rejects other formats", () => {
		expect(() => parseWav(new Uint8Array(44))).toThrow("not a WAV");
	});
});

describe("toDiscordPcm", () => {
	const left = (pcm: Int16Array) => pcm.filter((_, i) => i % 2 === 0);

	test("length, stereo duplication and DC gain", () => {
		const pcm = toDiscordPcm(new Int16Array(100).fill(1000), 8000);
		expect(pcm.length).toBe(100 * 6 * 2);
		for (let i = 0; i < pcm.length; i += 2) expect(pcm[i]).toBe(pcm[i + 1] as number);
		// Away from the edges, a constant stays constant.
		for (const s of left(pcm).slice(120, 480)) expect(Math.abs(s - 1000)).toBeLessThanOrEqual(1);
	});

	test("passes in-band tones in phase and interpolates between input samples", () => {
		const rate = 24000;
		const freq = 1000;
		const input = Int16Array.from({ length: 480 }, (_, i) =>
			Math.round(10000 * Math.sin((2 * Math.PI * freq * i) / rate)),
		);
		const out = left(toDiscordPcm(input, rate));
		for (let n = 100; n < 860; n++) {
			const expected = 10000 * Math.sin((2 * Math.PI * freq * n) / 48000);
			expect(Math.abs((out[n] as number) - expected)).toBeLessThan(150);
		}
	});

	test("gain clips instead of wrapping", () => {
		const pcm = toDiscordPcm(new Int16Array(50).fill(30000), 24000, 2);
		expect(Math.max(...pcm)).toBe(32767);
	});

	test("rejects non-integer ratios", () => {
		expect(() => toDiscordPcm(new Int16Array(1), 44100)).toThrow();
	});
});
