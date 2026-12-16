/** What @discordjs/voice's `StreamType.Raw` takes: 48 kHz, 16-bit signed little-endian, interleaved stereo. */
export const DISCORD_SAMPLE_RATE = 48_000;

/** Reads a canonical PCM WAV (16-bit mono, as both engines emit) into samples and rate. */
export function parseWav(wav: Uint8Array): { samples: Int16Array; sampleRate: number } {
	const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
	const tag = (offset: number) => String.fromCharCode(...wav.subarray(offset, offset + 4));
	if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a WAV file");
	let sampleRate = 0;
	for (let offset = 12; offset + 8 <= wav.byteLength; ) {
		const id = tag(offset);
		const size = view.getUint32(offset + 4, true);
		const body = offset + 8;
		if (id === "fmt ") {
			const format = view.getUint16(body, true);
			const channels = view.getUint16(body + 2, true);
			const bits = view.getUint16(body + 14, true);
			if (format !== 1 || channels !== 1 || bits !== 16) {
				throw new Error(`unsupported WAV: format ${format}, ${channels} ch, ${bits} bit`);
			}
			sampleRate = view.getUint32(body + 4, true);
		} else if (id === "data") {
			if (sampleRate === 0) throw new Error("WAV data before fmt chunk");
			// Engines may report a size past the end; trust the buffer.
			const end = Math.min(body + size, wav.byteLength);
			const samples = new Int16Array(Math.floor((end - body) / 2));
			for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(body + i * 2, true);
			return { samples, sampleRate };
		}
		offset = body + size + (size & 1);
	}
	throw new Error("WAV has no data chunk");
}

const TAPS_PER_PHASE = 24;
const filters = new Map<number, Float64Array[]>();

/**
 * Polyphase windowed-sinc lowpass for integer upsampling by `factor`, cut just below the input's Nyquist. Each phase
 * is normalized to unit DC gain. `phases[p][k]` weighs input sample `m - k + TAPS_PER_PHASE / 2` for output `m * factor + p`.
 */
function polyphase(factor: number): Float64Array[] {
	const cached = filters.get(factor);
	if (cached) return cached;
	const cutoff = 0.9; // fraction of the input Nyquist
	const half = TAPS_PER_PHASE / 2;
	const phases = Array.from({ length: factor }, (_, p) => {
		const taps = new Float64Array(TAPS_PER_PHASE);
		for (let k = 0; k < TAPS_PER_PHASE; k++) {
			// Distance in input samples between output m*factor+p and input m - k + half.
			const x = k - half + p / factor;
			const sinc = x === 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x);
			const window = 0.5 + 0.5 * Math.cos((Math.PI * x) / (half + 1)); // Hann over ±(half+1)
			taps[k] = sinc * window;
		}
		const sum = taps.reduce((a, b) => a + b, 0);
		return taps.map((t) => t / sum);
	});
	filters.set(factor, phases);
	return phases;
}

/**
 * How to fill in the samples between the input's. `sinc` is the accurate band-limited filter above. `linear` draws
 * straight lines between samples, which leaves faint high-frequency images above the input's Nyquist; for 8 kHz
 * AquesTalk1 that brightness is part of the voice people know from other bots, and `sinc` sounds muddy next to it.
 */
export type Upsampling = "sinc" | "linear";

/**
 * Upsamples mono PCM to Discord's 48 kHz stereo, scaled by `gain` and clipped. The input rate must divide 48000
 * (AquesTalk 8k, VOICEVOX 24k).
 */
export function toDiscordPcm(samples: Int16Array, sampleRate: number, method: Upsampling, gain = 1): Int16Array {
	const factor = DISCORD_SAMPLE_RATE / sampleRate;
	if (!Number.isInteger(factor) || factor < 1) throw new Error(`cannot upsample ${sampleRate} Hz to 48 kHz`);
	const out = new Int16Array(samples.length * factor * 2);
	const emit = (index: number, value: number) => {
		const v = Math.max(-32768, Math.min(32767, Math.round(value * gain)));
		out[index * 2] = v;
		out[index * 2 + 1] = v;
	};
	if (method === "linear") {
		for (let m = 0; m < samples.length; m++) {
			const a = samples[m] as number;
			const b = samples[m + 1] ?? a;
			for (let p = 0; p < factor; p++) emit(m * factor + p, a + ((b - a) * p) / factor);
		}
		return out;
	}
	const phases = polyphase(factor);
	const half = TAPS_PER_PHASE / 2;
	for (let m = 0; m < samples.length; m++) {
		for (let p = 0; p < factor; p++) {
			const taps = phases[p] as Float64Array;
			let acc = 0;
			for (let k = 0; k < TAPS_PER_PHASE; k++) {
				const i = m - k + half;
				if (i >= 0 && i < samples.length) acc += (taps[k] as number) * (samples[i] as number);
			}
			emit(m * factor + p, acc);
		}
	}
	return out;
}
