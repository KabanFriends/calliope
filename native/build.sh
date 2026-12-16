#!/usr/bin/env bash
# Builds (and optionally tests) the Mecari shim inside Mecari's own CI image.
#   native/build.sh          build native/out/libcalliope_mecari.so
#   native/build.sh test     run the shim's tests (uses models/ if present)
set -euo pipefail

MECARI_COMMIT=2ec33bb6b3d29c5dee03e869b9fabefb371e2146
BUILDER_IMAGE=gcr.io/google.com/absl-177019/oss-linux-latest@sha256:fd9e2ce179533e027466d47157a7581aec99de5a72b46ac43165a5d58855d3ba

root=$(cd "$(dirname "$0")/.." && pwd)
mode=${1:-build}
mkdir -p "$root/native/out"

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
    if [ '$mode' = test ]; then
      \$bazel test --config=opt --test_env=CALLIOPE_MECARI_MODEL=/models/mecari_prons_pitch.bin //calliope:all
    else
      \$bazel build --config=opt //calliope:libcalliope_mecari.so
      install -m 0644 bazel-bin/calliope/libcalliope_mecari.so /out/
      for lib in libc++.so.1 libc++abi.so.1 libunwind.so.1; do
        install -m 0644 /opt/llvm/lib/x86_64-unknown-linux-gnu/\$lib /out/
      done
    fi
  "
