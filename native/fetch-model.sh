#!/usr/bin/env bash
# Downloads, verifies, and decompresses the Mecari model into models/.
set -euo pipefail

RELEASE=models-20261212
NAME=mecari_prons_pitch.bin
SHA256=43c1a804539430e2551fcabe7b6f5ee8f5de0052d3d44602797afbee0a3f27f3

out=$(cd "$(dirname "$0")/.." && pwd)/models
mkdir -p "$out"
[ -f "$out/$NAME" ] && exit 0

tmp=$(mktemp "$out/.$NAME.xz.XXXXXX")
trap 'rm -f "$tmp" "$tmp.bin"' EXIT
curl -sSfL -o "$tmp" "https://github.com/google/mecari/releases/download/$RELEASE/$NAME.xz"
echo "$SHA256  $tmp" | sha256sum -c --quiet
xz -dc "$tmp" > "$tmp.bin"
mv "$tmp.bin" "$out/$NAME"
