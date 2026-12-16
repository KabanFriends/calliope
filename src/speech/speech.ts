import type { Config } from "../config.ts";
import type { FromWorker, ToWorker, WorkerInit } from "./protocol.ts";
import type { Provider, Voice, VoiceOption } from "./voice.ts";
import { voiceKey } from "./voice-options.ts";

type Listener = { audio(pcm: Int16Array): void; error(message: string): void; done(): void };

/** Main-thread handle on one provider's worker. */
class ProviderWorker {
	readonly #worker: Worker;
	readonly #listeners = new Map<number, Listener>();
	#nextId = 1;

	private constructor(
		worker: Worker,
		readonly voices: VoiceOption[],
		readonly detail: string,
	) {
		this.#worker = worker;
		worker.onmessage = (event: MessageEvent<FromWorker>) => {
			const message = event.data;
			if (message.type === "ready" || message.type === "fatal") return;
			const listener = this.#listeners.get(message.id);
			if (!listener) return;
			if (message.type === "audio") listener.audio(message.pcm);
			else if (message.type === "error") listener.error(message.message);
			else {
				this.#listeners.delete(message.id);
				listener.done();
			}
		};
	}

	static start(init: WorkerInit): Promise<ProviderWorker> {
		const worker = new Worker(new URL("./worker.ts", import.meta.url).href);
		return new Promise((resolve, reject) => {
			worker.onerror = (event) => reject(new Error(`${init.provider} worker crashed: ${event.message}`));
			worker.onmessage = (event: MessageEvent<FromWorker>) => {
				const message = event.data;
				if (message.type === "ready") resolve(new ProviderWorker(worker, message.voices, message.detail));
				else if (message.type === "fatal") {
					worker.terminate();
					reject(new Error(`${init.provider} worker failed to start: ${message.message}`));
				}
			};
			worker.postMessage({ type: "init", init } satisfies ToWorker);
		});
	}

	/** Synthesizes sentence by sentence. Aborting stops after the sentence in progress. */
	speak(text: string, voice: Voice, signal?: AbortSignal): AsyncIterable<Int16Array> {
		const id = this.#nextId++;
		const chunks: Int16Array[] = [];
		let finished = false;
		let failure: Error | undefined;
		let wake: (() => void) | undefined;
		const notify = () => {
			wake?.();
			wake = undefined;
		};
		this.#listeners.set(id, {
			audio: (pcm) => {
				chunks.push(pcm);
				notify();
			},
			error: (message) => {
				failure = new Error(message);
			},
			done: () => {
				finished = true;
				notify();
			},
		});
		const onAbort = () => this.#worker.postMessage({ type: "cancel", id } satisfies ToWorker);
		signal?.addEventListener("abort", onAbort, { once: true });
		this.#worker.postMessage({ type: "speak", id, text, voice } satisfies ToWorker);

		return {
			[Symbol.asyncIterator]: async function* () {
				try {
					while (true) {
						const chunk = chunks.shift();
						if (chunk) {
							if (!signal?.aborted) yield chunk;
							continue;
						}
						if (failure) throw failure;
						if (finished) return;
						await new Promise<void>((resolve) => {
							wake = resolve;
						});
					}
				} finally {
					signal?.removeEventListener("abort", onAbort);
				}
			},
		};
	}

	terminate() {
		this.#worker.terminate();
	}
}

/** Owns one worker per installed provider and routes each request to the voice's provider. */
export class Speech {
	private constructor(readonly workers: ReadonlyMap<Provider, ProviderWorker>) {}

	static async start(config: Config): Promise<Speech> {
		const inits: WorkerInit[] = [];
		if (config.aquestalk) inits.push({ provider: "aquestalk", mecari: config.mecari, aquestalk: config.aquestalk });
		if (config.voicevox) inits.push({ provider: "voicevox", mecari: config.mecari, voicevox: config.voicevox });
		const workers = await Promise.all(inits.map((init) => ProviderWorker.start(init)));
		return new Speech(new Map(inits.map((init, i) => [init.provider, workers[i] as ProviderWorker])));
	}

	/** Every installed voice, across providers. */
	get voices(): VoiceOption[] {
		return [...this.workers.values()].flatMap((w) => w.voices);
	}

	isInstalled(voice: Voice): boolean {
		const worker = this.workers.get(voice.provider);
		if (!worker) return false;
		// A stored preset or style may have been uninstalled (SDK 1.7.1 has no f3, for one).
		return worker.voices.some((o) => voiceKey(o) === voiceKey(voice));
	}

	speak(text: string, voice: Voice, signal?: AbortSignal): AsyncIterable<Int16Array> {
		const worker = this.workers.get(voice.provider);
		if (!worker) throw new Error(`${voice.provider} is not installed`);
		return worker.speak(text, voice, signal);
	}

	close() {
		for (const worker of this.workers.values()) worker.terminate();
	}
}
