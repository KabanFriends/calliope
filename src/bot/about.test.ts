import { describe, expect, test } from "bun:test";
import type { VoiceOption } from "../speech/voice.ts";
import { chunk, credits } from "./about.ts";

const TERMS = `# VOICEVOX 音声モデル 利用規約

## その他

ご利用の際は VOICEVOX を利用したことがわかるクレジット表記が必要です。

---

# 音声ライブラリ利用規約

## ずんだもん

「VOICEVOX:ずんだもん」とクレジットを記載すれば、商用・非商用で利用可能です。

## もち子さん

「VOICEVOX:もち子(cv 明日葉よもぎ)」とクレジットを記載すれば、
`;

const vv = (styleId: number, speaker: string): VoiceOption => ({
	provider: "voicevox",
	styleId,
	speaker,
	style: "ノーマル",
});

describe("credits", () => {
	test("quotes each installed character's own credit once, in install order", () => {
		const voices = [vv(3, "ずんだもん"), vv(1, "ずんだもん"), vv(20, "もち子さん")];
		expect(credits(voices, TERMS)).toEqual({
			aquestalk: false,
			voicevox: ["VOICEVOX:ずんだもん", "VOICEVOX:もち子(cv 明日葉よもぎ)"],
		});
	});

	test("falls back to VOICEVOX:<name> without a section or without the file", () => {
		expect(credits([vv(10, "雨晴はう")], TERMS).voicevox).toEqual(["VOICEVOX:雨晴はう"]);
		expect(credits([vv(3, "ずんだもん")], undefined).voicevox).toEqual(["VOICEVOX:ずんだもん"]);
	});

	test("credits AquesTalk only when a preset is installed", () => {
		expect(credits([{ provider: "aquestalk", preset: "f1" }], undefined)).toEqual({ aquestalk: true, voicevox: [] });
	});
});

describe("chunk", () => {
	test("packs items up to the limit without splitting one", () => {
		expect(chunk(["aaa", "bbb", "ccc"], ", ", 8)).toEqual(["aaa, bbb", "ccc"]);
		expect(chunk([], ", ")).toEqual([]);
	});
});
