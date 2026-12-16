/**
 * Integrated loudness (ITU-R BS.1770-4, in LUFS) of PCM as sent to Discord: 48 kHz interleaved stereo with both
 * channels equal, so only the left channel is measured. Used to calibrate voices against each other.
 */
export function integratedLoudness(pcm: Int16Array): number {
	const x = new Float64Array(pcm.length / 2);
	for (let i = 0; i < x.length; i++) x[i] = (pcm[i * 2] as number) / 32768;
	// K-weighting at 48 kHz: a high shelf, then a high pass.
	const k = biquad(
		biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]),
		[1, -2, 1],
		[-1.99004745483398, 0.99007225036621],
	);
	// 400 ms blocks with 75% overlap; absolute gate at −70 LUFS, then relative gate 10 LU below.
	const size = 19_200;
	const means: number[] = [];
	for (let start = 0; start + size <= k.length; start += size / 4) {
		let energy = 0;
		for (let i = start; i < start + size; i++) energy += (k[i] as number) ** 2;
		means.push(energy / size);
	}
	const lufs = (mean: number) => -0.691 + 10 * Math.log10(mean);
	const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
	const loud = means.filter((m) => lufs(m) > -70);
	if (loud.length === 0) return Number.NEGATIVE_INFINITY;
	const threshold = lufs(average(loud)) - 10;
	return lufs(average(loud.filter((m) => lufs(m) > threshold)));
}

function biquad(x: Float64Array, [b0, b1, b2]: number[], [a1, a2]: number[]): Float64Array {
	const y = new Float64Array(x.length);
	let x1 = 0;
	let x2 = 0;
	let y1 = 0;
	let y2 = 0;
	for (let i = 0; i < x.length; i++) {
		const x0 = x[i] as number;
		const y0 =
			(b0 as number) * x0 + (b1 as number) * x1 + (b2 as number) * x2 - (a1 as number) * y1 - (a2 as number) * y2;
		x2 = x1;
		x1 = x0;
		y2 = y1;
		y1 = y0;
		y[i] = y0;
	}
	return y;
}
