import { startBot } from "./bot/bot.ts";
import { loadConfig } from "./config.ts";
import { openStore } from "./db/store.ts";
import { Speech } from "./speech/speech.ts";

const config = loadConfig();
const store = openStore(config.databasePath);
const speech = await Speech.start(config);
for (const [provider, worker] of speech.workers) console.log(`${provider}: ${worker.detail}`);
console.log(`${speech.voices.length} voices installed`);
const stopBot = await startBot(config, store, speech);

let stopping = false;
async function shutdown(signal: string) {
	if (stopping) return;
	stopping = true;
	console.log(`${signal}: shutting down`);
	await stopBot();
	speech.close();
	store.close();
	process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
