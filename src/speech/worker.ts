/// <reference lib="webworker" />
// One per provider. All native calls (Mecari and the engine) happen here, never on the main thread.
import { parseWav, toDiscordPcm, type Upsampling } from "../audio/pcm.ts";
import { buildSentences, type Sentence } from "../pronunciation/accent-phrase.ts";
import { type Mecari, openMecari } from "../pronunciation/mecari.ts";
import { aquestalkGain } from "../providers/aquestalk/gain.ts";
import {
	AquesTalkError,
	type AquesTalkPreset,
	installedPresets,
	openAquesTalk,
} from "../providers/aquestalk/library.ts";
import { toAquesTalkNotation } from "../providers/aquestalk/notation.ts";
import { openVoicevox } from "../providers/voicevox/core.ts";
import { toVoicevoxKana } from "../providers/voicevox/notation.ts";
import type { FromWorker, ToWorker, WorkerInit } from "./protocol.ts";
import type { Voice, VoiceOption } from "./voice.ts";

declare const self: Worker;

type Engine = {
	voices: VoiceOption[];
	detail: string;
	upsampling: Upsampling;
	/** Linear gain applied to this voice's PCM, so every voice plays at about the same loudness. */
	gain(voice: Voice): number;
	/** Returns a WAV, or undefined if the sentence has nothing this engine can pronounce. */
	synthesize(sentence: Sentence, voice: Voice): Uint8Array | undefined;
};

function aquestalkEngine(config: Extract<WorkerInit, { provider: "aquestalk" }>["aquestalk"]): Engine {
	const aquestalk = openAquesTalk(config.lib64Dir, config.devKey);
	const synthesize = (sentence: Sentence, preset: AquesTalkPreset, speed: number): Uint8Array[] => {
		const koe = toAquesTalkNotation(sentence, aquestalk.version);
		if (koe === undefined) return [];
		try {
			return [aquestalk.synthesize(preset, koe, speed)];
		} catch (error) {
			// Too long for one call: split at a phrase boundary and synthesize the halves.
			if (!(error instanceof AquesTalkError && error.tooLong) || sentence.phrases.length < 2) throw error;
			const mid = Math.ceil(sentence.phrases.length / 2);
			return [
				...synthesize({ phrases: sentence.phrases.slice(0, mid), question: false }, preset, speed),
				...synthesize({ phrases: sentence.phrases.slice(mid), question: sentence.question }, preset, speed),
			];
		}
	};
	return {
		voices: installedPresets(config.lib64Dir).map((preset) => ({ provider: "aquestalk", preset })),
		detail: `SDK ${aquestalk.version}, ${config.devKey ? "license key set" : "evaluation mode"}`,
		upsampling: "linear",
		gain: (voice) => (voice.provider === "aquestalk" ? aquestalkGain(aquestalk.version, voice.preset) : 1),
		synthesize(sentence, voice) {
			if (voice.provider !== "aquestalk") throw new Error(`AquesTalk worker got a ${voice.provider} voice`);
			const wavs = synthesize(sentence, voice.preset, voice.speed);
			return wavs.length <= 1 ? wavs[0] : concatWavs(wavs);
		},
	};
}

function voicevoxEngine(config: Extract<WorkerInit, { provider: "voicevox" }>["voicevox"]): Engine {
	const voicevox = openVoicevox(config);
	return {
		voices: [...voicevox.styles.values()].map((s) => ({
			provider: "voicevox",
			styleId: s.id,
			speaker: s.speaker,
			style: s.name,
		})),
		upsampling: "sinc",
		// The reference level: AquesTalk is calibrated to match VOICEVOX.
		gain: () => 1,
		detail: `${voicevox.gpu ? "GPU" : "CPU"} (requested ${config.acceleration}), ${voicevox.styles.size} styles`,
		synthesize(sentence, voice) {
			if (voice.provider !== "voicevox") throw new Error(`VOICEVOX worker got a ${voice.provider} voice`);
			const kana = toVoicevoxKana(sentence);
			if (kana === undefined) return undefined;
			const query = voicevox.audioQueryFromKana(kana, voice.styleId);
			query.speedScale = voice.speed;
			query.pitchScale = voice.pitch;
			query.intonationScale = voice.intonation;
			query.volumeScale = voice.volume;
			return voicevox.synthesis(query, voice.styleId);
		},
	};
}

/** Joins WAVs of the same format by concatenating their samples into the first one's header. */
function concatWavs(wavs: Uint8Array[]): Uint8Array {
	const parsed = wavs.map(parseWav);
	const rate = parsed[0]?.sampleRate ?? 0;
	const total = parsed.reduce((n, p) => n + p.samples.length, 0);
	const samples = new Int16Array(total);
	let offset = 0;
	for (const p of parsed) {
		samples.set(p.samples, offset);
		offset += p.samples.length;
	}
	return encodeWav(samples, rate);
}

function encodeWav(samples: Int16Array, sampleRate: number): Uint8Array {
	const out = new Uint8Array(44 + samples.byteLength);
	const v = new DataView(out.buffer);
	out.set(new TextEncoder().encode("RIFF\0\0\0\0WAVEfmt "), 0);
	v.setUint32(4, 36 + samples.byteLength, true);
	v.setUint32(16, 16, true);
	v.setUint16(20, 1, true);
	v.setUint16(22, 1, true);
	v.setUint32(24, sampleRate, true);
	v.setUint32(28, sampleRate * 2, true);
	v.setUint16(32, 2, true);
	v.setUint16(34, 16, true);
	out.set(new TextEncoder().encode("data"), 36);
	v.setUint32(40, samples.byteLength, true);
	out.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), 44);
	return out;
}

let mecari: Mecari | undefined;
let engine: Engine | undefined;
/** Requests accepted but not finished; only these can be cancelled, so late cancels leave nothing behind. */
const pending = new Set<number>();
const cancelled = new Set<number>();
/** Requests run one at a time, in arrival order. */
let queue: Promise<void> = Promise.resolve();

const post = (message: FromWorker, transfer: Transferable[] = []) => self.postMessage(message, transfer);
const yieldToEvents = () => new Promise((resolve) => setTimeout(resolve, 0));

async function speak(id: number, text: string, voice: Voice) {
	const analyzer = mecari;
	if (!analyzer || !engine) throw new Error("worker not initialized");
	// Mecari drops newlines without a phrase break, so each line is analyzed on its own.
	const sentences = text
		.split("\n")
		.filter((line) => line.trim())
		.flatMap((line) => buildSentences(analyzer.analyze(line)));
	for (const sentence of sentences) {
		await yieldToEvents(); // lets a cancel message arrive
		if (cancelled.has(id)) break;
		const wav = engine.synthesize(sentence, voice);
		if (!wav) continue;
		const { samples, sampleRate } = parseWav(wav);
		const pcm = toDiscordPcm(samples, sampleRate, engine.upsampling, engine.gain(voice));
		post({ type: "audio", id, pcm }, [pcm.buffer]);
	}
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
	const message = event.data;
	switch (message.type) {
		case "init": {
			try {
				const { init } = message;
				mecari = openMecari(init.mecari.library, init.mecari.model);
				mecari.analyze("準備"); // pays the ~50 ms first-call warmup now
				engine = init.provider === "aquestalk" ? aquestalkEngine(init.aquestalk) : voicevoxEngine(init.voicevox);
				post({ type: "ready", voices: engine.voices, detail: engine.detail });
			} catch (error) {
				post({ type: "fatal", message: String((error as Error).stack ?? error) });
			}
			break;
		}
		case "speak": {
			const { id, text, voice } = message;
			pending.add(id);
			queue = queue.then(async () => {
				try {
					if (!cancelled.has(id)) await speak(id, text, voice);
				} catch (error) {
					post({ type: "error", id, message: (error as Error).message });
				} finally {
					pending.delete(id);
					cancelled.delete(id);
					post({ type: "done", id });
				}
			});
			break;
		}
		case "cancel":
			if (pending.has(message.id)) cancelled.add(message.id);
			break;
	}
};
