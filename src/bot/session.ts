import { PassThrough } from "node:stream";
import {
	AudioPlayerStatus,
	createAudioPlayer,
	createAudioResource,
	entersState,
	StreamType,
	type VoiceConnection,
	VoiceConnectionStatus,
} from "@discordjs/voice";
import type { Speech } from "../speech/speech.ts";
import type { Voice } from "../speech/voice.ts";

/** One utterance: a chat message (with its ID, for ⏩) or an announcement. */
export type Utterance = { text: string; voice: Voice; messageId?: string };

type Item = Utterance & { stream: PassThrough; abort: AbortController };

/**
 * A guild's voice connection and its playback queue. Items start synthesizing as soon as they are queued (each
 * provider worker serializes its own requests) but play strictly in queue order, each as one continuous stream.
 */
export class GuildSession {
	readonly #player = createAudioPlayer({
		// The player stops a resource after this many 20 ms frames without data. A message's next sentence can take
		// seconds to synthesize on CPU, so wait (sending silence) instead; a finished stream still ends normally.
		behaviors: { maxMissedFrames: 30_000 / 20 },
	});
	readonly #queue: Item[] = [];
	#current: Item | undefined;
	#destroyed = false;

	constructor(
		readonly guildId: string,
		public voiceChannelId: string,
		public textChannelId: string,
		readonly connection: VoiceConnection,
		private readonly speech: Speech,
		private readonly onDestroyed: () => void,
	) {
		connection.subscribe(this.#player);
		this.#player.on(AudioPlayerStatus.Idle, () => this.#playNext());
		this.#player.on("error", (error) => console.error(`[${guildId}] playback error:`, error.message));
		connection.on(VoiceConnectionStatus.Disconnected, async () => {
			// Moving between channels also passes through Disconnected; only give up if it does not recover.
			try {
				await Promise.race([
					entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
					entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
				]);
			} catch {
				this.destroy("voice connection lost");
			}
		});
		connection.on(VoiceConnectionStatus.Destroyed, () => this.destroy("voice connection destroyed"));
	}

	/** The message currently being read, if any. */
	get currentMessageId(): string | undefined {
		return this.#current?.messageId;
	}

	enqueue(utterance: Utterance) {
		if (this.#destroyed) return;
		const item: Item = { ...utterance, stream: new PassThrough(), abort: new AbortController() };
		this.#queue.push(item);
		void this.#synthesize(item);
		if (!this.#current) this.#playNext();
	}

	/** Stops the current message and drops everything queued. */
	skipAll() {
		for (const item of this.#queue.splice(0)) this.#cancel(item);
		if (this.#current) this.#cancel(this.#current);
		this.#player.stop(true);
	}

	/** `reason` is logged, so an unexpected leave can be traced. */
	destroy(reason: string) {
		if (this.#destroyed) return;
		this.#destroyed = true;
		console.log(`[${this.guildId}] left ${this.voiceChannelId}: ${reason}`);
		this.skipAll();
		this.#player.removeAllListeners();
		if (this.connection.state.status !== VoiceConnectionStatus.Destroyed) this.connection.destroy();
		this.onDestroyed();
	}

	async #synthesize(item: Item) {
		try {
			for await (const pcm of this.speech.speak(item.text, item.voice, item.abort.signal)) {
				if (item.abort.signal.aborted) break;
				item.stream.write(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
			}
		} catch (error) {
			console.error(`[${this.guildId}] synthesis failed for ${JSON.stringify(item.text)}:`, (error as Error).message);
		} finally {
			item.stream.end();
		}
	}

	#cancel(item: Item) {
		item.abort.abort();
		item.stream.destroy();
	}

	#playNext() {
		this.#current = this.#queue.shift();
		if (!this.#current || this.#destroyed) return;
		this.#player.play(createAudioResource(this.#current.stream, { inputType: StreamType.Raw }));
	}
}
