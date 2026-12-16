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
 * Played in place of a message that is cut off. Stopping the player abruptly leaves listeners' Opus decoders to
 * conceal the missing packets, which they do by fading the last voice out; real silent frames end it cleanly.
 */
const CUT_SILENCE = new Uint8Array((48_000 * 2 * 2 * 200) / 1000); // 200 ms of 48 kHz 16-bit stereo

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
	/** What the player is playing: a queued item, the silence after a cut, or nothing. */
	#current: Item | "silence" | undefined;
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
		return typeof this.#current === "object" ? this.#current.messageId : undefined;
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
		this.#cut();
	}

	/** Forgets a deleted message: stops reading it if it is playing (then goes on), or drops it from the queue. */
	forget(messageId: string) {
		const index = this.#queue.findIndex((item) => item.messageId === messageId);
		const [queued] = index === -1 ? [] : this.#queue.splice(index, 1);
		if (queued) this.#cancel(queued);
		if (this.currentMessageId === messageId) this.#cut();
	}

	/** `reason` is logged, so an unexpected leave can be traced. */
	destroy(reason: string) {
		if (this.#destroyed) return;
		this.#destroyed = true;
		console.log(`[${this.guildId}] left ${this.voiceChannelId}: ${reason}`);
		for (const item of this.#queue.splice(0)) this.#cancel(item);
		if (typeof this.#current === "object") this.#cancel(this.#current);
		this.#player.removeAllListeners();
		this.#player.stop(true);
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

	/** Cuts off the playing message with a moment of silence; the queue resumes when the silence ends. */
	#cut() {
		if (typeof this.#current !== "object") return;
		this.#cancel(this.#current);
		this.#current = "silence";
		const silence = new PassThrough();
		silence.end(CUT_SILENCE);
		// Replacing the resource does not pass through Idle, so the queue waits for the silence to finish.
		this.#player.play(createAudioResource(silence, { inputType: StreamType.Raw }));
	}

	#playNext() {
		this.#current = this.#queue.shift();
		if (!this.#current || this.#destroyed) return;
		this.#player.play(createAudioResource(this.#current.stream, { inputType: StreamType.Raw }));
	}
}
