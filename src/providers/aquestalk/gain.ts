import { AQUESTALK_GAIN_DB } from "./gain.generated.ts";
import type { AquesTalkPreset, AquesTalkVersion } from "./library.ts";

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Linear gain that brings a preset of the given SDK version to VOICEVOX's median loudness. A preset not measured yet
 * gets the median correction of that version's measured ones.
 */
export function aquestalkGain(version: AquesTalkVersion, preset: AquesTalkPreset): number {
	const table: Partial<Record<AquesTalkPreset, number>> = AQUESTALK_GAIN_DB[version];
	const db = table[preset] ?? median(Object.values(table));
	return 10 ** (db / 20);
}
