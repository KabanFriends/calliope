// DISCORD_TOKEN=… bun scripts/voice-spike.ts
// Joins the first voice channel that has a human in it, plays an AquesTalk1 clip, and leaves.
import { dlopen, FFIType, ptr, toArrayBuffer } from "bun:ffi";
import {
	AudioPlayerStatus,
	createAudioPlayer,
	createAudioResource,
	entersState,
	joinVoiceChannel,
	VoiceConnectionStatus,
} from "@discordjs/voice";
import { Client, Events, GatewayIntentBits } from "discord.js";

const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN is not set");

const root = new URL("..", import.meta.url).pathname;
const wavPath = `${root}native/out/voice-spike.wav`;

function synthesize(koe: string): Uint8Array {
	const { symbols, close } = dlopen(`${root}vendor/aqtk1_lnx/lib64/f1/libAquesTalk.so`, {
		AquesTalk_Synthe_Utf8: { args: [FFIType.ptr, FFIType.i32, FFIType.ptr], returns: FFIType.ptr },
		AquesTalk_FreeWave: { args: [FFIType.ptr], returns: FFIType.void },
	});
	const size = new Int32Array(1);
	const wav = symbols.AquesTalk_Synthe_Utf8(Buffer.from(`${koe}\0`), 100, ptr(size));
	if (wav === null) throw new Error(`AquesTalk error ${size[0]}`);
	const bytes = new Uint8Array(toArrayBuffer(wav, 0, size[0])).slice();
	symbols.AquesTalk_FreeWave(wav);
	close();
	return bytes;
}

await Bun.write(wavPath, synthesize("こちらわ/てすとです。きこえたら/おしえてくださ'い。"));

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
const timeout = setTimeout(() => {
	console.error("Timed out after 60 s");
	process.exit(1);
}, 60_000);

client.once(Events.ClientReady, async (c) => {
	console.log(`Logged in as ${c.user.tag} in ${c.guilds.cache.size} guild(s)`);
	const target = c.guilds.cache
		.flatMap((g) => g.voiceStates.cache)
		.find((vs) => vs.channel !== null && vs.member !== null && !vs.member.user.bot);
	if (!target?.channel) {
		console.error("No human found in any voice channel. Join one and rerun.");
		process.exit(1);
	}
	const { channel } = target;
	console.log(`Joining #${channel.name} in ${channel.guild.name} (with ${target.member?.displayName})`);

	const connection = joinVoiceChannel({
		channelId: channel.id,
		guildId: channel.guild.id,
		adapterCreator: channel.guild.voiceAdapterCreator,
		selfDeaf: true,
	});
	connection.on("stateChange", (from, to) => console.log(`  connection: ${from.status} -> ${to.status}`));
	connection.on("error", (e) => console.error("  connection error:", e));
	connection.on("debug", (m) => {
		if (/dave|e2ee|encrypt/i.test(m)) console.log(`  debug: ${m}`);
	});

	try {
		const t0 = performance.now();
		await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
		console.log(`Ready in ${(performance.now() - t0).toFixed(0)} ms`);

		const player = createAudioPlayer();
		player.on("stateChange", (from, to) => console.log(`  player: ${from.status} -> ${to.status}`));
		player.on("error", (e) => console.error("  player error:", e));
		connection.subscribe(player);
		player.play(createAudioResource(wavPath));
		await entersState(player, AudioPlayerStatus.Playing, 10_000);
		await entersState(player, AudioPlayerStatus.Idle, 30_000);
		console.log("Playback finished");
	} finally {
		connection.destroy();
		clearTimeout(timeout);
		await client.destroy();
	}
});

await client.login(token);
