import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { installedPresets } from "./providers/aquestalk/library.ts";

const ROOT = resolve(import.meta.dir, "..");
const path = (fallback: string) =>
	z
		.string()
		.default(fallback)
		.transform((p) => resolve(ROOT, p));

const envSchema = z.object({
	DISCORD_TOKEN: z.string().min(1),
	/** Registers slash commands to this guild only (instant updates while developing) instead of globally. */
	DISCORD_DEV_GUILD_ID: z.string().regex(/^\d+$/).optional(),
	DATABASE_PATH: path("data/calliope.db"),
	MECARI_LIBRARY: path("native/out/libcalliope_mecari.so"),
	MECARI_MODEL: path("models/mecari_prons_pitch.bin"),
	/** The SDK's lib64 directory, holding one `<preset>/libAquesTalk.so` per preset. No presets = provider disabled. */
	AQUESTALK_LIB64_DIR: path("vendor/aqtk1_lnx/lib64"),
	AQUESTALK_DEV_KEY: z.string().min(1).optional(),
	/** Output of VOICEVOX's downloader: c_api/, onnxruntime/, dict/, models/. No c_api/ = provider disabled. */
	VOICEVOX_DIR: path("vendor/voicevox_core"),
	/** Directory holding libvoicevox_onnxruntime.so.*; override to use the CUDA build. */
	VOICEVOX_ONNXRUNTIME_DIR: z.string().optional(),
	VOICEVOX_ACCELERATION: z.enum(["auto", "cpu", "gpu"]).default("cpu"),
	VOICEVOX_CPU_THREADS: z.coerce.number().int().min(0).default(0),
});

export type Config = ReturnType<typeof loadConfig>;
export type AquesTalkConfig = NonNullable<Config["aquestalk"]>;
export type VoicevoxProviderConfig = NonNullable<Config["voicevox"]>;

/** Parses the environment once at startup. Nothing else reads `process.env`. */
export function loadConfig(env: Record<string, string | undefined> = process.env) {
	const parsed = envSchema.safeParse(env);
	if (!parsed.success) {
		throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
	}
	const e = parsed.data;
	const require = (file: string, what: string) => {
		if (!existsSync(file)) throw new Error(`${what} not found at ${file}`);
		return file;
	};
	const mecari = {
		library: require(e.MECARI_LIBRARY, "Mecari shim (run native/build.sh)"),
		model: require(e.MECARI_MODEL, "Mecari model (run native/fetch-model.sh)"),
	};
	// Judged by contents, not by the directory existing: a container bind mount whose host path is missing shows up
	// as an empty directory.
	const aquestalk =
		installedPresets(e.AQUESTALK_LIB64_DIR).length > 0
			? { lib64Dir: e.AQUESTALK_LIB64_DIR, devKey: e.AQUESTALK_DEV_KEY }
			: undefined;
	const vv = e.VOICEVOX_DIR;
	const voicevox = existsSync(`${vv}/c_api`)
		? {
				coreLibrary: require(`${vv}/c_api/lib/libvoicevox_core.so`, "VOICEVOX CORE"),
				onnxruntimeLibrary: findOnnxruntime(
					e.VOICEVOX_ONNXRUNTIME_DIR ? resolve(ROOT, e.VOICEVOX_ONNXRUNTIME_DIR) : `${vv}/onnxruntime/lib`,
				),
				openJtalkDictDir: require(`${vv}/dict/open_jtalk_dic_utf_8-1.11`, "OpenJTalk dictionary"),
				modelsDir: require(`${vv}/models/vvms`, "VOICEVOX models"),
				/** Credit lines per character; without it every character gets the plain `VOICEVOX:<name>`. */
				termsFile: existsSync(`${vv}/models/TERMS.txt`) ? `${vv}/models/TERMS.txt` : undefined,
				acceleration: e.VOICEVOX_ACCELERATION,
				cpuThreads: e.VOICEVOX_CPU_THREADS,
			}
		: undefined;
	if (!aquestalk && !voicevox) {
		throw new Error(`No voice provider found (looked in ${e.AQUESTALK_LIB64_DIR} and ${vv})`);
	}
	return {
		discordToken: e.DISCORD_TOKEN,
		devGuildId: e.DISCORD_DEV_GUILD_ID,
		databasePath: e.DATABASE_PATH,
		mecari,
		aquestalk,
		voicevox,
	};
}

/** VOICEVOX's ONNX Runtime build ships as libvoicevox_onnxruntime.so.<version>. */
function findOnnxruntime(dir: string): string {
	const file = existsSync(dir) ? readdirSync(dir).find((f) => /^libvoicevox_onnxruntime\.so\.\d/.test(f)) : undefined;
	if (!file) throw new Error(`VOICEVOX ONNX Runtime (libvoicevox_onnxruntime.so.*) not found in ${dir}`);
	return `${dir}/${file}`;
}
