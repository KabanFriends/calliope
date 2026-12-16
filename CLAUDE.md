# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Calliope is a self-hosted Japanese text-to-speech bot for Discord. It joins a voice channel, reads aloud messages from a linked text channel, and announces members joining and leaving. Users pick a voice provider (AquesTalk1, "ゆっくりボイス", or VOICEVOX) and tune speed, pitch, speaker, etc. Each server has its own dictionary (with user-reorderable word priority), interface language, and reading settings (e.g. whether to read the username before the message).

**Status: early implementation.** Done so far: the Mecari shim and its binding, the TS scaffold, config, the message normalizer, the dictionary, the `AccentPhrase` builder, both engines' bindings and renderers, the speech workers (`src/speech/`), storage, the bot with every command below, the container image (`Dockerfile`, `compose.yaml`, `.github/workflows/image.yml`), and the credits behind /settings' About button. Update this file when reality diverges.

## Fixed constraints

- **Local synthesis on the host's hardware.** No remote TTS or NLP services. Latency from message to audio must stay low enough for live conversation.
- **Mecari, not MeCab.** Readings and pitch accents come from [Mecari](https://github.com/google/mecari) for accuracy. Do not add MeCab/OpenJTalk-based fallbacks. VOICEVOX CORE may still need its OpenJTalk dictionary to load, but always drive it through its kana input path, never its own text analysis.
- **x86-64 Linux only, containerized.** No macOS/Windows/ARM support. All native dependencies are built or installed inside the container, not on the developer's host.
- **License-restricted binaries are never committed or baked into images.** The AquesTalk1 SDK license forbids redistributing it or modifying its files, including renaming them. Keep the SDK's own layout (`lib64/<preset>/libAquesTalk.so`) intact in the gitignored `vendor/aqtk1_lnx/` and mount it into the container. VOICEVOX models are supplied the same way.
- **AquesTalk1 runs in evaluation mode for now.** In evaluation mode every ナ行/マ行 mora is spoken as 「ヌ」. This is expected, not a bug in our kana rendering. An optional license key from config (`AQUESTALK_DEV_KEY`) is passed to `AquesTalk_SetDevKey` once per loaded library before any synthesis, and that call is the only thing that changes. That function exists only in SDK 2.0, so a key is only valid with 2.0; with 1.7.1, or with a key the SDK rejects, startup fails with a clear error (every preset is loaded up front when a key is set, so a bad key cannot surface on first speech instead).

## Stack

| Concern | Choice |
|---|---|
| Runtime / language | Bun + TypeScript (strict) |
| Discord | discord.js 14.28 + @discordjs/voice 0.19 (DAVE via `@snazzah/davey` 0.1.x), native `@discordjs/opus` (listed in `trustedDependencies` so Bun runs its install script), AES-GCM from Bun's crypto. Verified under Bun 1.4 with `scripts/voice-spike.ts`: DAVE protocol v1 negotiated, MLS handshake done, playback OK. Pin exact versions. |
| Native interop | `bun:ffi` against C ABIs, called only from Worker threads |
| Pronunciation | Mecari (C++20, Bazel, clang-only) wrapped by our own C ABI shim, using the `mecari_prons_pitch.bin` model (pronunciation, e.g. は→わ, plus accent phrases) |
| Voice providers | AquesTalk1 Linux **1.7.1** evaluation SDK (`AquesTalk_Synthe_Utf8`; preferred because 2.0 changed the voice audibly) or **2.0** (the version still sold, licensed with a key). Both are supported; the version is detected at startup (2.0 exports `AquesTalk_SetDevKey`) and logged, never configured and VOICEVOX CORE 0.17 C API, both loaded via `bun:ffi` without extra glue |
| Audio | No ffmpeg. The worker upsamples each sentence (AquesTalk1 8 kHz, VOICEVOX 24 kHz, both 16-bit mono WAV) by an integer factor to 48 kHz stereo (`src/audio/pcm.ts`): VOICEVOX with a polyphase windowed-sinc filter, AquesTalk1 with linear interpolation, because the sinc filter removes the faint images above 4 kHz and the voice then sounds muddy next to the ゆっくり users know from other bots. AquesTalk1 presets are also turned down, per preset, to VOICEVOX's median loudness (`gain.generated.ts`, BS.1770 meter in `src/audio/loudness.ts`); out of the box they are 3–10 dB louder. The result is played as `StreamType.Raw`, so only Opus encoding (@discordjs/opus) remains. This avoids spawning an ffmpeg process per message. |
| Storage | SQLite (`bun:sqlite`) + Drizzle ORM, migrations via drizzle-kit |
| Lint/format | Biome |
| Tests | `bun test` (TS), `bazel test` (native shim) |

## Commands

```sh
bun install
bun run dev                          # bun --watch src/index.ts
bun test                             # all TS tests
bun test src/text/dictionary.test.ts # single file
bun test -t "priority"               # tests matching a name pattern
bun run typecheck                    # tsc --noEmit (Bun does not type-check)
bun run lint                         # biome check .
bun run lint:fix                     # biome check --write .
bun run db:generate                  # drizzle-kit generate, after schema changes

native/fetch-model.sh                # download + verify mecari_prons_pitch.bin into models/
native/build.sh                      # build the Mecari shim into native/out/ (the Dockerfile's `shim` stage, ~12 min cold)
native/build.sh test                 # run the shim's gtests against models/
bun scripts/mecari-smoke.ts [text…]  # print Mecari output via bun:ffi, accent marks inline
DISCORD_TOKEN=… bun scripts/voice-spike.ts  # join the VC you're in, speak an AquesTalk1 line, leave
bun scripts/voicevox-bench.ts [cpu|gpu] [threads] [vvm] [style]  # VOICEVOX timing (GPU needs the env vars below)
bun scripts/notation-check.ts [file]  # text → Mecari → both renderers → both real engines; reports rejected input
bun scripts/probe-moras.ts           # regenerate src/providers/*/moras.generated.ts from the engines
bun scripts/speech-smoke.ts [text]   # real workers end to end: timings, abort, writes native/out/speech-*.wav
bun scripts/calibrate-loudness.ts     # measure every voice, regenerate the AquesTalk1 per-preset gain table

docker compose up --build            # the supported way to run the full bot (needs .env; see .env.example)
docker compose -f compose.yaml -f compose.gpu.yaml up --build  # VOICEVOX on an NVIDIA GPU (untested so far)
```

Pure-TS tests (text normalization, dictionary matching, kana rendering) must run without native libraries. Tests that load `.so` files or models are skipped unless `CALLIOPE_NATIVE_TESTS=1`, and run inside the container.

## User flow

- **`/join [channel]`**: run by a user who is in a voice channel. The bot joins that voice channel and reads the given text channel, defaulting to the voice channel's own built-in text chat.
- **`/leave`** (alias **`/disconnect`**): anyone may run it; the bot leaves the voice channel.
- Join and leave confirmations are **embeds** and **not ephemeral** (everyone in the channel sees them).
- **Don't read a message at all**: start it with `;`. Such messages are never queued.
- **Skip**: run `/skip`, send a message that is exactly `s`, or react with ⏩ (fast forward) to the message currently being read. All three do the same thing: they stop the current message **and drop every queued message**. A cut never just stops the player: 200 ms of real silent audio replaces the message (`CUT_SILENCE` in `src/bot/session.ts`), because listeners' Opus decoders otherwise conceal the missing packets by fading the last syllable out.
- **Deleting a message** stops reading it if it is playing (the queue then continues) and drops it if it is still queued. Bulk deletes count too.
- **`/setvoice voice:`**: sets the caller's own voice (global across servers). The option autocompletes from every installed voice (labels 「ずんだもん（ノーマル）」 / 「ゆっくり（女声1）」, values `voicevox:3` / `aquestalk:f1`; AquesTalk1 preset names are AQUEST's own from its online demo, which names only f1–f3, m1, m2 and r1, so jgr, imd1 and dvd show as their codes); search ignores width, case and kana type, the current voice is marked ✅ and listed first when nothing is typed. Settings of the same provider (speed, pitch, …) carry over; switching provider resets them. The reply is ephemeral.
- **`/voicesettings [speed] [pitch] [intonation] [volume]`**: shows or changes the caller's own voice parameters (ephemeral). Values are integers in display units (percent; pitch in hundredths, −15〜15). Each provider supports its own subset and range, declared once in `src/speech/voice-params.ts`; AquesTalk1 has speed only (50–300), VOICEVOX all four (speed 50–200). An unsupported or out-of-range value changes nothing.
- **`/settings [language] [read_username] [announce] [max_length]`**: server settings. Anyone may view them (ephemeral); changing them requires Manage Server, checked by the handler, and a member without it gets an ephemeral refusal. Viewing is ephemeral, a change is posted publicly and in the newly chosen language. Both carry an **About** button (`src/bot/about.ts`) that anyone may click; it answers ephemerally with the credits: AquesTalk1 (株式会社アクエスト) if installed, one 「VOICEVOX:…」 per installed character in the wording of the downloader's `models/TERMS.txt` (`VOICEVOX:<name>` for a character without a section there), and Mecari.
- **`/dict add|remove|move|list`**: the server dictionary, open to everyone. `add` registers or re-reads a word (reading in hiragana or katakana), `move` sets its 1-based priority (1 wins overlaps), `remove` and `move` autocomplete existing words, `list` shows 20 per page in priority order (ephemeral), with ◀️ ▶️ buttons under the embed when there is more than one page; a click re-reads the dictionary and edits the message in place. Changes are posted publicly; `add` and `remove` as embeds (word, reading and priority `n / total`; removal shows just the word). At most 1000 entries per server.
- On connecting, the bot says 「接続しました」 in its own voice (ずんだもん ノーマル, or AquesTalk1 f1 without VOICEVOX).
- `;`, `s` and the ⏩ reaction get **no response** from the bot. They act silently. `/skip` must still answer its interaction, because Discord shows "This interaction failed" otherwise.

## Architecture

### Speech pipeline

Every utterance, whether a chat message or a join/leave announcement, goes through the same pipeline:

1. **Trigger**: `messageCreate` in a linked text channel, or `voiceStateUpdate` for join/leave (rendered from a localized template).
2. **Normalize** (pure TS): port of `getReadableContents` in `.ref/discord-talk-bot/src/text/content.ts` (the user's previous TTS bot, gitignored reference). Use its speech mode (`omitUrl: true`) and keep its rules, except that emoji are read rather than removed. Parse with `discord-markdown-parser` (`"extended"`) and walk the AST:
   - code block → `<プログラム>`; spoiler → `<ネタバレ>` (content not read); custom emoji → its name with `_` as spaces (Mecari reads `_` as アンダーバー); Unicode emoji → kept for Mecari, which verbalizes them (😀 → にっこりわらう), minus skin-tone modifiers (else it reads 中間の肌色); bare URL (link text equals target) → `<URL>`; `br` → newline.
   - `@everyone`/`@here` kept; user → `@` + member display name (fall back to user display name, then `@ユーザー`); channel → `#name` (else `#チャンネル`); role → `@name` (else `@ロール`).
   - timestamps (`<t:…:fmt>`) in JST: `t` `<H時m分>`, `T` `<H時m分s秒>`, `d`/`D` `<YYYY年M月D日>`, `f`/none `<YYYY年M月D日 H時m分>`, `F` adds `X曜日`, `R` relative (`<N秒|分|時間|日|ヶ月|年前/後>`, thresholds 60 s / 1 h / 1 d / 30 d / 365 d).
   - other nodes: recurse into `content`.
   - stickers → each name in `<…>` (`_` as spaces), after the text, or alone when there is none (instead of the attachment placeholders below).
   - empty content: first attachment's MIME → `<画像>` / `<動画>` / `<音声>`, otherwise `<添付ファイル>`; no attachments → `<添付データ>`.

   Two deliberate fixes over the reference: format timestamps with `Intl` in `Asia/Tokyo` instead of shifting the `Date` by +9 h (that only works on a UTC host), and compute `R` from the real timestamp (the reference measured it from the shifted date, so it was off by 9 hours). Take mention lookups as a plain resolver argument rather than a discord.js `Message`, so the normalizer stays unit-testable. Then enforce a length cap and prepend the username if the server setting is on.
3. **Dictionary** (pure TS, `src/text/dictionary.ts`): Mecari's lexicon is a compiled model, so user words cannot be injected into it. Instead, matched surfaces are **replaced inline with their reading in katakana** before Mecari runs. Mecari reads katakana literally and still predicts the accent and the following particles in context (hiragana gets segmented into odd words, so readings are stored as katakana). Overlaps are resolved by the user-defined list order, not by length, which is why reordering exists. Each entry claims its occurrences in turn, skipping spans that an earlier entry already claimed. Matching runs on NFKC text, case-insensitive for ASCII, but the output keeps the original case (Mecari reads `AWS` and `aws` alike, and the next step needs it).
   **Laughter** (`src/text/laughter.ts`), right after the dictionary so a server entry such as `w杯` wins: a run of lowercase `w` with no Latin letter or digit beside it becomes hiragana わら, once per `w` up to 6 (`それなwww` → それなわらわらわら). Not the kanji 「笑」: Mecari reads it えみ or しょう unless a word precedes it. Capital `W` and `w` inside words (`wow`, `new`) stay letters.
4. **Analyze** (Mecari via FFI): produces accent phrases. Our internal representation is a provider-neutral `AccentPhrase[]` (moras, accent nucleus position, pause and question boundaries), not a provider's kana notation.
5. **Render + synthesize** (provider worker): each provider converts `AccentPhrase[]` to its own input format (AquesTalk 音声記号列; VOICEVOX's AquesTalk-like kana → AudioQuery), applies the user's voice settings, and returns PCM.
6. **Play**: a per-guild queue plays clips strictly in message order. Synthesis may run ahead of playback, but must not reorder it. Each message is synthesized **sentence by sentence** (required by VOICEVOX's kana rules and AquesTalk1's length limits, and it starts playback sooner on CPU). It is played as **one continuous audio resource**, a stream the worker appends sentence PCM to in order, so there are no player restarts between sentences. The pause between sentences is the engines' own edge silence (VOICEVOX `prePhonemeLength`/`postPhonemeLength`), tuned in the audio query rather than by trimming PCM.

### Native boundary

- **Mecari shim** (`native/mecari/`, API in `calliope_mecari.h`, TS binding in `src/pronunciation/mecari.ts`). It exports four functions: open (mmaps and verifies the model), close, analyze (UTF-8 text → JSON), and free_string. It is not a standalone Bazel module. Mecari's `MODULE.bazel` overrides only take effect when Mecari is the root module, so `native/build.sh` copies `native/mecari/` into a Mecari checkout pinned by commit (`MECARI_COMMIT`) as the `//calliope` package. It builds there inside Mecari's own pinned CI image (`BUILDER_IMAGE`), with a Bazel cache in the `calliope-bazel-cache` Docker volume. To upgrade Mecari, bump both pins together.
- **Shim runtime requirements**: the `.so` needs glibc ≥ 2.38, and links libc++/libc++abi/libunwind dynamically. `build.sh` copies those three into `native/out/`, and the shim finds them via `RUNPATH=$ORIGIN`, so keep the four files together. ICU data is embedded through upstream's `//mecari/web_demo:wasm_icu_init` (called in open). Without it, BCR's ICU looks for its data through Bazel runfiles and segfaults when dlopen'ed. Bazel tests run inside runfiles, so gtests cannot catch that class of bug. Always confirm shim changes with `bun scripts/mecari-smoke.ts`.
- **Mecari output semantics** (what the `AccentPhrase` builder consumes): tokens → parts. Each part has `pron` (hiragana as pronounced: は→わ, を→お, long vowels as ー) and `accent {phraseStart, downPitch}`. `downPitch` is local to the part (1-based mora, 0 = no fall), and there is at most one fall per phrase. Special prons: `sil-s`/`sil-m`/`sil-l` are short/medium/long pauses (。、 → `sil-m`, `<` `>` → `sil-s`), `∅` is silent (e.g. ！), `*` is unknown. Pauses don't distinguish 。 from 、, and questions are not marked in `pron`, so sentence ends and questions come from token **surfaces**, which Mecari normalizes to ASCII (`？`→`?`, `！`→`!`, `．`→`.`). **Newlines are dropped without starting a new phrase**, so analyze each line separately. Numbers, dates, emoji and Latin text are verbalized by Mecari itself (e.g. `Bot` → ぼっと). The first analyze call costs ~50 ms of warmup, later calls 1–5 ms.
- **Mora inventories differ per engine** (e.g. AquesTalk1 has を and ー but no ゔ, AquesTalk1 1.7.1 lacks くぁ/ぐぁ/ふゅ and others that 2.0 has; VOICEVOX has ゔ and てゃ but no を or ー; neither has ぢ/づ). They are not hand-written: `scripts/probe-moras.ts` asks each engine and generates `moras.generated.ts`. AquesTalk1's file has one entry per SDK version; the probe replaces only the version found at `AQUESTALK_LIB64_DIR`, so run it once per version (point `AQUESTALK_LIB64_DIR` at an unmodified 2.0 `lib64` outside the repo for 2.0). `scripts/calibrate-loudness.ts` works the same way for `gain.generated.ts`. `fitSentence` (`src/pronunciation/fit.ts`) adapts a sentence to an inventory by substituting, splitting, spelling out ー or dropping moras, and it keeps the accent nucleus. Renderers must go through it. Re-run the probe when upgrading an engine, then `scripts/notation-check.ts` (it also takes a fuzz file).
- AquesTalk1 and VOICEVOX CORE already expose C APIs, so they are bound directly with `bun:ffi` in TS with no C++ wrapper.
- FFI calls are synchronous and would stall the Discord gateway and voice UDP timing. **Never call native code on the main thread.** Each provider has one dedicated Worker, which serializes calls to that library and loads its own Mecari analyzer (models are memory-mapped, so the copies share memory). VOICEVOX parallelizes internally via its `cpu_num_threads` option.
- `bun:ffi` is marked experimental. If it proves unreliable for a library, the fallback is an N-API addon for that library, not moving native calls to the main thread.

### AquesTalk1 specifics

The SDK docs (in `vendor/aqtk1_lnx/`: `prog_guide_linux.pdf` for the API in 1.7.1, `aqtk1_lnx_man.pdf` in 2.0, `siyo_onseikigou.pdf` for the input notation) are the source of truth. `vendor/aqtk1_lnx/` holds the unchanged contents of `aqtk1-lnx-eva_171.zip` (its top folder is `aqtk1-lnx-eva`). A host with 2.0 instead mounts 2.0's unmodified `lib64` the same way; nothing else changes. The 1.7.1 evaluation license (`aqtk1_lnx_eva_lic.pdf`) allows use only to evaluate the product, and forbids letting third parties use it or demonstrating it to them. The points that shape our code:

- **One `.so` per voice preset**: f1, f2, m1, m2, r1, jgr, imd1, dvd in 1.7.1 (2.0 adds f3). The installed set is read from `lib64/`, and a stored voice whose preset is missing falls back to a random voice for that message without overwriting the choice. All share the same filename and symbols and have no SONAME. Open each preset with its own `bun:ffi` `dlopen` handle, lazily, and keep the handles for the life of the worker. The library is documented as multithread-safe.
- **The only synthesis parameter is speed** (50–300%, default 100). There is no pitch or volume control.
- **API**: `AquesTalk_Synthe_Utf8(koe, speed, &size)` returns a malloc'd WAV that must be released with `AquesTalk_FreeWave`. On failure it returns NULL and `size` holds an error code (105 = undefined reading symbol, 200–204 = input too long or too many symbols in a phrase). Map these codes to typed errors.
- **Input notation (音声記号列)**: hiragana written as pronounced (は→わ, long vowels as 「ー」), which matches the output of Mecari's `prons` model. Put `'` after the accent-nucleus mora (after the whole mora: `じゅ'`, never `じ'ゅ`). A flat (平板) phrase has no mark, and a phrase may have at most one. Phrases are separated by `/` (or `;` `+` `,` `、`), and every sentence must end with 「。」「？」 or 「、」. Invalid sequences include a phrase starting with 「ー」, 「っっ」, and 「っー」.
- **Length limits are real**: the renderer splits long input at sentence boundaries into several synthesis calls and concatenates the PCM, rather than relying on error 200/202/204.

### VOICEVOX specifics

Target VOICEVOX CORE 0.17.x (C API, header `voicevox_core.h`). Get it with the official downloader (`download-linux-x64`), which fetches the C API, VOICEVOX's own ONNX Runtime build, the VVM models, and the OpenJTalk dictionary into `vendor/voicevox_core/` (gitignored, mounted into the container). The downloader shows the model and ONNX Runtime terms and requires typing `y`; the user has accepted them (2026-12-16), so automation may pipe `y` in. Talk models only: `--models-pattern '[0-9]*.vvm'`.

- **Licensing**: CORE source and its builds from 0.16 on are MIT. The ONNX Runtime build and the VVM models are free for commercial and non-commercial use, but require a `VOICEVOX:<character>` credit and compliance with each character's own terms. Decompiling or reverse-engineering them is prohibited, so never try to unpack or convert VVM files. Use them only through CORE.
- **By-value option structs**: several functions take small structs by value, which `bun:ffi` cannot express. All of them are ≤ 8 bytes of integers, so under the x86-64 SysV ABI each travels in one register and is passed as a scalar: `VoicevoxLoadOnnxruntimeOptions` → the filename pointer, `VoicevoxInitializeOptions` → `u64` (`acceleration_mode | cpu_num_threads << 32`), `VoicevoxLoadVoiceModelOptions` → `i32`, `VoicevoxSynthesisOptions`/`TtsOptions` → `bool`. Re-check this if CORE adds fields to these structs. Working bindings are in `scripts/voicevox-bench.ts`.
- **Kana notation (verified against 0.17.1, stricter than AquesTalk's)**: katakana only. **Every** accent phrase needs exactly one `'`, and a flat (平板) phrase puts it after the last mora. `ー` is rejected, so spell out the vowel (キョー → キョオ). The only separators are `/` (no pause) and `、` (pause). There is no `。`, no trailing separator, and `？` is allowed only at the very end, so send **one sentence per call**. `_` before a mora marks it unvoiced.
- **Kana path**: `voicevox_synthesizer_create_audio_query_from_kana` → adjust speed/pitch/intonation/volume fields in the AudioQuery JSON → `voicevox_synthesizer_synthesis`. Free returned strings and WAVs with `voicevox_string_free` / `voicevox_bytes_free`. `voicevox_synthesizer_new` takes an `OpenJtalkRc`, so ship the dictionary even though we never use its text analysis.
- **Keep `outputSamplingRate` at 24000.** Other values already trigger a validation warning that is slated to become an error. The worker upsamples it instead.
- **One synthesis at a time per voice model.** CORE holds a mutex per loaded model, so concurrent requests for the same model serialize. Use `cpu_num_threads` in `VoicevoxInitializeOptions` (0 = auto) for per-call parallelism.
- **Measured performance** (`bun scripts/voicevox-bench.ts`, model 0.vvm, style 3, after warmup). Model load takes ~0.8 s, audio query ~1–3 ms.

  | Hardware | 1.1 s clip | 3.5 s clip | 9.0 s clip |
  |---|---|---|---|
  | CPU, i7-4770 (2013, 4C/8T) | 386 ms (RTF 0.36) | 1.12 s (RTF 0.32) | 2.7 s (RTF 0.30) |
  | CUDA, GTX 1060 (Pascal) | 146 ms (RTF 0.14) | 239 ms (RTF 0.07) | 458 ms (RTF 0.05) |

  `cpu_num_threads` 0 (auto), 4 and 8 perform the same on 4 physical cores.
- **CUDA setup pitfall**: the downloader's default picks are incompatible. It takes ONNX Runtime 1.17.3, the newest non-prerelease, which needs cuDNN 8, but additional-libraries 0.3.0, which ships cuDNN 9 for ONNX Runtime 1.23. Pin `--additional-libraries-version 0.2.1`. The CUDA set lives in `vendor/voicevox_core_cuda/` (onnxruntime + additional_libraries, ~2.7 GB). Run with `VOICEVOX_ORT_DIR=…/onnxruntime/lib` and `LD_LIBRARY_PATH=…/additional_libraries:…/onnxruntime/lib`. This combination works on Pascal (sm_61) and Ampere (sm_86, driver 620). `VOICEVOX_ACCELERATION=auto` with the CUDA set falls back to the CPU when CUDA does not initialize.
- **CPU is the baseline; GPU is optional.** The production GPU may go away, so the default container and default config must perform acceptably on CPU only. CUDA is opt-in: a config value sets `acceleration_mode` explicitly (log which mode actually initialized), and a separate compose override adds the NVIDIA runtime and the CUDA libraries (`download --devices cuda`). DirectML is Windows-only and irrelevant here. Keep latency acceptable on CPU by synthesizing sentence by sentence and starting playback as soon as the first sentence is ready, rather than waiting for the whole message.

### Voice settings model

AquesTalk1 and VOICEVOX expose different parameters (AquesTalk1: preset + speed only; VOICEVOX: speaker/style IDs, speed, pitch, intonation, volume). Store per-user settings as a discriminated union keyed by provider, validated at load. Do not flatten them into one shared parameter set.

A user with no voice configuration gets a **random voice** the first time the bot needs one. It is picked uniformly from all available voices (every AquesTalk1 preset and every VOICEVOX style that is installed), with default parameters, and **persisted immediately**, so the user keeps the same voice until they change it.

### Localization

Two separate mechanisms:
- **Slash command names and descriptions** use Discord's `name_localizations`/`description_localizations`, which follow each user's client locale.
- **Bot replies and announcement templates** use the server's language setting. Message catalogs are typed TS objects with one file per language. The base language's catalog defines the key type, so a missing translation is a compile error.

### Configuration

Paths to native libraries and models, the bot token, and the DB path come from environment variables. They are parsed and validated once in a single config module at startup; other code receives typed config and never reads `process.env` directly.

### Container

`Dockerfile`, multi-stage, linux/amd64 only:
- **`shim`**: Mecari's own pinned CI image (`MECARI_BUILDER`) builds the shim in a Mecari checkout at `MECARI_COMMIT`. Those two `ARG` lines are the single source of the pins; `native/build.sh` reads them and builds this same stage. No BuildKit features are used (`docker buildx` is not installed on the dev machine), so there is no Bazel cache mount; the layer cache skips the stage unless `native/mecari` or the pins change.
- **`model`**: runs `native/fetch-model.sh` (download, SHA-256 check, decompress).
- **Runtime**: `oven/bun:1.4.5-slim`, which is Debian trixie (glibc 2.41 ≥ the shim's 2.38), plus `libatomic1`, the shim's only extra system library. `/app/licenses/` holds the licenses of the third-party code in the image: Mecari (which covers the model) and every external repository that contributes C++ code to the shim, collected by the `shim` stage from Bazel, plus LLVM's for libc++, libc++abi and libunwind (committed under `licenses/llvm/`, from the `llvmorg-<version>` tag matching the builder's clang). It runs as `bun` (uid 1000) and works with a read-only root filesystem (`BUN_RUNTIME_TRANSPILER_CACHE_PATH=0`; writes go to `/data` and `/tmp`).

The voice engines are never in the image. The host mounts them read-only at `/opt/aquestalk/lib64` (the SDK's `lib64/`, 1.7.1 or 2.0) and `/opt/voicevox` (the downloader's output). A provider counts as installed only if its files are there (any preset under `lib64/`, `c_api/` for VOICEVOX), because a bind mount whose host path is missing appears as an empty directory. The SQLite database is `/data/calliope.db`.

`compose.yaml` takes `DISCORD_TOKEN` from `.env` or the shell (so it never has to be written to disk), and `docker compose logs` needs it set too (use `docker logs` otherwise). `compose.gpu.yaml` adds the NVIDIA device and VOICEVOX's CUDA libraries from `vendor/voicevox_core_cuda/`. `.github/workflows/image.yml` type-checks, lints and tests, then pushes `ghcr.io/kabanfriends/calliope` (`master`/`sha-*` on push, semver and `latest` on `v*` tags).

Deployment details for any particular host do not belong in this public repository.

### License

Calliope's own code is MIT (`LICENSE`, `package.json`). It stays permissive on purpose: it loads the proprietary AquesTalk1 library at run time, which a GPL/AGPL license would make awkward. `README.md` tells users that the voice engines keep their own terms.
