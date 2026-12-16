// bun scripts/notation-check.ts [file]
// Runs text (one message per line; built-in corpus by default) through Mecari, the AccentPhrase builder and both
// renderers, then feeds every sentence to the real AquesTalk1 and VOICEVOX engines and reports what they reject.
import { buildSentences } from "../src/pronunciation/accent-phrase.ts";
import { openMecari } from "../src/pronunciation/mecari.ts";
import { openAquesTalk } from "../src/providers/aquestalk/library.ts";
import { toAquesTalkNotation } from "../src/providers/aquestalk/notation.ts";
import { openVoicevox } from "../src/providers/voicevox/core.ts";
import { toVoicevoxKana } from "../src/providers/voicevox/notation.ts";

const root = new URL("..", import.meta.url).pathname;
const vv = `${root}vendor/voicevox_core/`;

const CORPUS = [
	"今日は東京へ行きますか？",
	"え、本当！？すごいね。",
	"ｗｗｗ笑",
	"<URL>見て",
	"えーっと…あっ",
	"ヴァイオリンを弾く～",
	"Hello world. 3.14です!!",
	"ぁぃぅぇぉ",
	"ーあ",
	"っっっ",
	"それなｗ",
	"@かばん 明日の22時からVCやる？",
	"<2025年12月6日 土曜日 14時46分>に集合",
	"ﾜﾛﾀ",
	"(´・ω・`)",
	"うおおおおおおおおおおおお",
	"ちょっと待って、今行く！！！",
	"Discordのボットを作っています",
	"#雑談 にURL貼っといた",
	"1,000,000円ほしい",
	"そうなんだ……",
	"マジで？？？？",
	"え？",
	"？",
	"ん",
	"んー",
	"ふぁ～",
	"ヴ",
	"〆切は明日",
	"①②③",
	"C++とTypeScript",
	"100%無理",
	"ぴえん🥺",
	"大丈夫だよ！ありがとう〜",
	"これは長い文章のテストです、句読点がたくさんあっても、ちゃんと読めるかどうか、確認しています。",
];

const lines = process.argv[2] ? (await Bun.file(process.argv[2]).text()).split("\n") : CORPUS;

const mecari = openMecari(`${root}native/out/libcalliope_mecari.so`, `${root}models/mecari_prons_pitch.bin`);
// AQUESTALK_LIB64_DIR picks the SDK (e.g. a 2.0 copy); defaults to vendor/aqtk1_lnx/lib64.
const aquestalk = openAquesTalk(process.env.AQUESTALK_LIB64_DIR ?? `${root}vendor/aqtk1_lnx/lib64`);
console.log(`AquesTalk1 SDK ${aquestalk.version}`);
const voicevox = openVoicevox({
	coreLibrary: `${vv}c_api/lib/libvoicevox_core.so`,
	onnxruntimeLibrary: `${vv}onnxruntime/lib/libvoicevox_onnxruntime.so.1.17.3`,
	openJtalkDictDir: `${vv}dict/open_jtalk_dic_utf_8-1.11`,
	modelsDir: `${vv}models/vvms`,
	acceleration: "cpu",
	cpuThreads: 0,
});
const synthesizeVoicevox = !process.env.QUERY_ONLY;

let sentences = 0;
let failures = 0;
for (const line of lines.filter((l) => l.trim())) {
	for (const sentence of buildSentences(mecari.analyze(line))) {
		sentences++;
		const koe = toAquesTalkNotation(sentence, aquestalk.version);
		const kana = toVoicevoxKana(sentence);
		const errors: string[] = [];
		if (koe === undefined || kana === undefined) errors.push("rendered to nothing");
		try {
			if (koe) aquestalk.synthesize("f1", koe, 100);
		} catch (e) {
			errors.push(`AquesTalk: ${(e as Error).message}`);
		}
		try {
			if (kana) {
				const query = voicevox.audioQueryFromKana(kana, 3);
				if (synthesizeVoicevox) voicevox.synthesis(query, 3);
			}
		} catch (e) {
			errors.push(`VOICEVOX: ${(e as Error).message}`);
		}
		if (errors.length > 0) failures++;
		console.log(`${errors.length ? "✗" : "✓"} ${JSON.stringify(line)}\n    ${koe}\n    ${kana}`);
		for (const error of errors) console.log(`    ${error}`);
	}
}
console.log(`\n${sentences} sentences, ${failures} rejected; ${voicevox.styles.size} VOICEVOX styles installed`);
voicevox.close();
aquestalk.close();
mecari.close();
