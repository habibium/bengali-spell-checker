#!/usr/bin/env bash
# Builds dist/zip/bnspell-chrome.zip and bnspell-firefox.zip from a clean tree.
# The release workflow runs it, and AMO reviewers run it on the source archive.
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"
# Machine paths end up in the WASM's panic messages; remapping them makes the build byte-identical across machines.
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=${RUSTUP_HOME:-$HOME/.rustup}=/rustup --remap-path-prefix=${root}=/src ${RUSTFLAGS:-}"
cd "$root"
pnpm install --frozen-lockfile
pnpm --filter bengali-spell-checker build:dictionary
pnpm --filter bengali-spell-checker build:wasm
pnpm --filter browser-extension zip
