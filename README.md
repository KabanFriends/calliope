# Calliope

A self-hosted Japanese text-to-speech bot for Discord. It joins a voice channel and reads the messages of a linked text
channel aloud, using AquesTalk1 (ゆっくり) or VOICEVOX voices. Pronunciations and pitch accents come from
[Mecari](https://github.com/google/mecari). Everything runs locally on the host.

## Running

The bot runs as a container (x86-64 Linux only). The voice engines are not in the image, so you supply them yourself
and mount them read-only:

- **AquesTalk1**: the unmodified `lib64/` of the AquesTalk1 Linux SDK (1.7.1 or 2.0), at `vendor/aqtk1_lnx/lib64`.
- **VOICEVOX**: the output of VOICEVOX CORE's downloader, at `vendor/voicevox_core`.

At least one engine must be present. Then:

```sh
cp .env.example .env   # set DISCORD_TOKEN
docker compose up -d --build
```

## Licenses

Calliope's own code is under the [MIT License](LICENSE). That license does not cover the voice engines. Their own
terms apply to anyone who runs the bot:

- **AquesTalk1** is proprietary software by AQUEST Corp. (株式会社アクエスト). The evaluation version may only be
  used to evaluate the product; using it for others requires a license from AQUEST.
- **VOICEVOX** voices require a `VOICEVOX:<character>` credit, and each character has its own terms. Some characters
  are non-commercial only. See `models/TERMS.txt` in the downloader's output. The bot shows the credits for the
  installed voices under the About button of `/settings`.

The container image includes third-party code (Mecari and its dependencies, LLVM's C++ runtime). Their licenses are
in `/app/licenses/` in the image.
