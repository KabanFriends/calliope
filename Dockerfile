# Calliope's image: the bot, the Mecari shim and the Mecari model. linux/amd64 only, because the shim, AquesTalk1 and
# VOICEVOX CORE's Linux build are all x86-64.
#
# The voice engines are NOT in the image. Their licenses forbid redistributing them, so the host supplies them
# read-only at run time (see compose.yaml):
#   /opt/aquestalk/lib64   the AquesTalk1 SDK's lib64/ (1.7.1 or 2.0), unmodified
#   /opt/voicevox          the output of VOICEVOX CORE's downloader (c_api/, onnxruntime/, dict/, models/)
# Either may be left out; at least one must be there.

# Pins for the shim. native/build.sh reads these two lines too, so bump them here only, and together: Mecari's
# MODULE.bazel overrides assume its own CI image.
ARG MECARI_COMMIT=2ec33bb6b3d29c5dee03e869b9fabefb371e2146
ARG MECARI_BUILDER=gcr.io/google.com/absl-177019/oss-linux-latest@sha256:fd9e2ce179533e027466d47157a7581aec99de5a72b46ac43165a5d58855d3ba

# The shim builds inside a Mecari checkout as its //calliope package (see CLAUDE.md, "Native boundary").
FROM ${MECARI_BUILDER} AS shim
ARG MECARI_COMMIT
ENV USE_BAZEL_VERSION=9.x
WORKDIR /mecari
RUN git init -q . \
	&& git remote add origin https://github.com/google/mecari.git \
	&& git fetch -q --depth 1 origin "$MECARI_COMMIT" \
	&& git checkout -q FETCH_HEAD
COPY native/mecari calliope
# Docker's layer cache skips this step unless native/mecari or the pins change.
RUN bazel build --config=opt //calliope:libcalliope_mecari.so \
	&& mkdir /out \
	&& install -m 0644 bazel-bin/calliope/libcalliope_mecari.so /out/ \
	&& for lib in libc++.so.1 libc++abi.so.1 libunwind.so.1; do \
		install -m 0644 "/opt/llvm/lib/x86_64-unknown-linux-gnu/$lib" /out/; \
	done
# The license of every external repository that contributes C++ code to the shim, plus Mecari's own (it also covers
# the model). Over-inclusive on purpose: a test-only repository costs a few kilobytes, a missing one a violation.
RUN external="$(bazel info output_base)/external" \
	&& mkdir -p /licenses/mecari \
	&& cp LICENSE /licenses/mecari/ \
	&& bazel cquery 'kind("cc_library|cc_import", deps(//calliope:libcalliope_mecari.so))' --output=label 2>/dev/null \
		| sed -n 's|^@@*\([^/+]*\)+*//.*|\1|p' | sort -u | grep -vx -e bazel_tools -e rules_cc \
		| while read -r repo; do \
			dir="$external/$repo+"; [ -d "$dir" ] || dir="$external/$repo"; \
			mkdir -p "/licenses/$repo"; \
			find "$dir/" -maxdepth 1 -type f \( -iname 'licen[cs]e*' -o -iname 'copying*' -o -iname 'notice*' \) \
				-exec cp {} "/licenses/$repo/" \; ; \
			[ -n "$(ls "/licenses/$repo")" ] || { echo "no license file for $repo" >&2; exit 1; }; \
		done \
	&& test -d /licenses/icu

FROM debian:trixie-slim AS model
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates curl xz-utils \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY native/fetch-model.sh native/
RUN native/fetch-model.sh

# Bun's own image, so the runtime matches the version the lockfile was made with. Slim is Debian trixie, whose
# glibc (2.41) satisfies the shim's >= 2.38.
FROM oven/bun:1.4.5-slim AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.4.5-slim
# The shim's one system dependency beyond glibc (libc++ links it for atomics).
RUN apt-get update \
	&& apt-get install -y --no-install-recommends libatomic1 \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json tsconfig.json LICENSE ./
COPY drizzle drizzle
COPY src src
# The shim finds libc++ and friends through RUNPATH=$ORIGIN, so the four files stay together.
COPY --from=shim /out native/out
COPY --from=model /build/models models
# Licenses of the third-party code above: the shim's dependencies, and LLVM's for libc++, libc++abi and libunwind.
COPY --from=shim /licenses licenses
COPY licenses licenses

ENV DATABASE_PATH=/data/calliope.db \
	AQUESTALK_LIB64_DIR=/opt/aquestalk/lib64 \
	VOICEVOX_DIR=/opt/voicevox \
	BUN_RUNTIME_TRANSPILER_CACHE_PATH=0
# The SQLite database lives here. BUN_RUNTIME_TRANSPILER_CACHE_PATH=0 keeps Bun from writing a cache, so with /data
# mounted the container can run with a read-only root filesystem.
RUN mkdir -p /data && chown bun:bun /data
VOLUME /data

USER bun
CMD ["bun", "src/index.ts"]
