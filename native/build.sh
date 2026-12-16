#!/usr/bin/env bash
# Builds (and optionally tests) the Mecari shim inside Mecari's own CI image.
#   native/build.sh          build native/out/libcalliope_mecari.so
#   native/build.sh test     run the shim's tests (uses models/ if present)
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
mode=${1:-build}
mkdir -p "$root/native/out"

# The image build compiles the shim the same way: build its `shim` stage and copy the four files out.
if [ "$mode" = build ]; then
  docker build --target shim -t calliope-shim "$root"
  container=$(docker create calliope-shim)
  trap 'docker rm -f "$container" >/dev/null' EXIT
  docker cp "$container:/out/." "$root/native/out/"
  exit 0
fi

# The pins live in the Dockerfile (one source of truth); the tests run in the same builder image.
pin() { sed -n "s/^ARG $1=//p" "$root/Dockerfile"; }
MECARI_COMMIT=$(pin MECARI_COMMIT)
BUILDER_IMAGE=$(pin MECARI_BUILDER)

docker run --rm -v calliope-bazel-cache:/cache "$BUILDER_IMAGE" \
  chown "$(id -u):$(id -g)" /cache

docker run --rm \
  -u "$(id -u):$(id -g)" \
  -e HOME=/cache/home \
  -e USER=builder \
  -e USE_BAZEL_VERSION=9.x \
  -v calliope-bazel-cache:/cache \
  -v "$root/native/mecari:/overlay/calliope:ro" \
  -v "$root/native/out:/out" \
  -v "$root/models:/models:ro" \
  "$BUILDER_IMAGE" bash -euo pipefail -c "
    src=/cache/mecari-$MECARI_COMMIT
    if [ ! -d \$src/.git ]; then
      git clone -q https://github.com/google/mecari.git \$src.tmp
      git -C \$src.tmp checkout -q $MECARI_COMMIT
      mv \$src.tmp \$src
    fi
    cd \$src
    rm -rf calliope && cp -r /overlay/calliope calliope
    bazel='bazel --output_user_root=/cache/bazel'
    \$bazel test --config=opt --test_env=CALLIOPE_MECARI_MODEL=/models/mecari_prons_pitch.bin //calliope:all
  "
