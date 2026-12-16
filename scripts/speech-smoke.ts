// bun scripts/speech-smoke.ts [text]
// Starts the real provider workers, speaks with one voice per provider, and writes native/out/speech-<provider>.wav
// (48 kHz stereo, as sent to Discord). Also checks that aborting stops a message early.
import { loadConfig } from "../src/config.ts";
import { Speech } from "../src/speech/speech.ts";
import type { Voice } from "../src/speech/voice.ts";

const text =
	process.argv[2] ??
	"こんにちは、Calliopeです。今日はいい天気ですね！\n散歩に行きませんか？それとも、家でゆっくりしますか。";
const root = new URL("..", import.meta.url).pathname;
const config = loadConfig({ ...process.env, DISCORD_TOKEN: process.env.DISCORD_TOKEN ?? "unused" });

let t = performance.now();
const speech = await Speech.start(config);
console.log(`workers ready in ${(performance.now() - t).toFixed(0)} ms`);
for (const [provider, worker] of speech.workers) console.log(`  ${provider}: ${worker.detail}`);
console.log(`  ${speech.voices.length} voices installed`);

function wav48kStereo(chunks: Int16Array[]): Uint8Array {
	const bytes = chunks.reduce((n, c) => n + c.byteLength, 0);
	const out = new Uint8Array(44 + bytes);
	const v = new DataView(out.buffer);
	out.set(new TextEncoder().encode("RIFF\0\0\0\0WAVEfmt "), 0);
	v.setUint32(4, 36 + bytes, true);
	v.setUint32(16, 16, true);
	v.setUint16(20, 1, true);
	v.setUint16(22, 2, true);
	v.setUint32(24, 48000, true);
	v.setUint32(28, 48000 * 4, true);
	v.setUint16(32, 4, true);
	v.setUint16(34, 16, true);
	out.set(new TextEncoder().encode("data"), 36);
	v.setUint32(40, bytes, true);
	let offset = 44;
	for (const c of chunks) {
		out.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), offset);
		offset += c.byteLength;
	}
	return out;
}

const voices: Voice[] = [];
if (speech.workers.has("aquestalk")) voices.push({ provider: "aquestalk", preset: "f1", speed: 100 });
if (speech.workers.has("voicevox"))
	voices.push({ provider: "voicevox", styleId: 3, speed: 1, pitch: 0, intonation: 1, volume: 1 });

for (const voice of voices) {
	// Warm up model loading so the timings below reflect steady state.
	for await (const _ of speech.speak("あ", voice));
	t = performance.now();
	let first = 0;
	const chunks: Int16Array[] = [];
	for await (const pcm of speech.speak(text, voice)) {
		if (chunks.length === 0) first = performance.now() - t;
		chunks.push(pcm);
	}
	const total = performance.now() - t;
	const audio = chunks.reduce((n, c) => n + c.length, 0) / 2 / 48000;
	const path = `${root}native/out/speech-${voice.provider}.wav`;
	await Bun.write(path, wav48kStereo(chunks));
	console.log(
		`${voice.provider}: ${chunks.length} sentences, ${audio.toFixed(2)} s audio, first ${first.toFixed(0)} ms, all ${total.toFixed(0)} ms → ${path}`,
	);

	const abort = new AbortController();
	let received = 0;
	for await (const _ of speech.speak(text, voice, abort.signal)) {
		received++;
		abort.abort();
	}
	console.log(`  abort after first sentence: received ${received} of ${chunks.length}`);
}
speech.close();
