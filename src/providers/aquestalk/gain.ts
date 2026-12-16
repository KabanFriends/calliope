import { AQUESTALK_GAIN_DB } from "./gain.generated.ts";
import type { AquesTalkPreset } from "./library.ts";

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Linear gain that brings a preset to VOICEVOX's median loudness. Presets not yet measured (e.g. f3 from SDK 2.0)
 * get the median correction of the measured ones.
 */
export function aquestalkGain(preset: AquesTalkPreset): number {
	const table: Partial<Record<AquesTalkPreset, number>> = AQUESTALK_GAIN_DB;
	const db = table[preset] ?? median(Object.values(AQUESTALK_GAIN_DB));
	return 10 ** (db / 20);
}
