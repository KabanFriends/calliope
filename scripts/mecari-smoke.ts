// bun scripts/mecari-smoke.ts [sentence...]
// Prints Mecari's tokens with accent marks inline: "/" starts a phrase, "'" marks the fall.
import { type MecariPart, openMecari } from "../src/pronunciation/mecari";

const root = new URL("..", import.meta.url).pathname;
const mecari = openMecari(`${root}native/out/libcalliope_mecari.so`, `${root}models/mecari_prons_pitch.bin`);

const samples = process.argv.slice(2);
const sentences =
	samples.length > 0
		? samples
		: [
				"東京へ行きます。",
				"今日は良い天気ですね！",
				"これは何ですか？",
				"2026年12月16日の午後3時に、会議室Bで",
				"雨が降っている。でも、傘がない…",
				"Discordで読み上げBotを作ってるよw",
				"橋を渡る。箸を使う。端を歩く。",
				"😀👍 草",
				"見て <URL> これ",
				"<プログラム> を貼りました @ユーザー #チャンネル",
				"<2026年12月16日 火曜日 15時30分> に集合",
			];

function mark(part: MecariPart): string {
	const { pron, accent } = part;
	if (accent === null) return `[${pron}]`;
	const moras = [...pron.matchAll(/.[ゃゅょぁぃぅぇぉゎ]?/gu)].map((m) => m[0]);
	const body = moras.map((m, i) => (i + 1 === accent.downPitch ? `${m}'` : m)).join("");
	return `${accent.phraseStart ? "/" : ""}${body}`;
}

for (const sentence of sentences) {
	const start = performance.now();
	const tokens = mecari.analyze(sentence);
	const ms = (performance.now() - start).toFixed(2);
	console.log(`\n${sentence}  (${ms} ms)`);
	console.log(`  ${tokens.map((t) => t.parts.map(mark).join("")).join(" ")}`);
	for (const t of tokens) console.log(`    ${t.surface}\t${JSON.stringify(t.parts)}`);
}
mecari.close();
