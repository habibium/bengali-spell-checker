#!/usr/bin/env bash
# wasm-bindgen-cli must match the wasm-bindgen crate in Cargo.lock.
set -euo pipefail
version="$(python3 -c 'import pathlib; lines=pathlib.Path("Cargo.lock").read_text().splitlines(); print(next(lines[i+1].split(chr(34))[1] for i,line in enumerate(lines) if line=="name = "+chr(34)+"wasm-bindgen"+chr(34)))')"
asset="wasm-bindgen-${version}-x86_64-unknown-linux-musl"
base="https://github.com/rustwasm/wasm-bindgen/releases/download/${version}"
# The release URL redirects to a signed asset URL. A stale token is HTTP 618, which curl does not retry.
download() {
  url="$1"
  dest="$2"
  attempt=1
  while [ "$attempt" -le 5 ]; do
    if curl -fsSL "$url" -o "$dest"; then
      return 0
    fi
    echo "download failed (attempt ${attempt}): ${url}" >&2
    sleep "$attempt"
    attempt=$((attempt + 1))
  done
  return 1
}
download "${base}/${asset}.tar.gz" "/tmp/${asset}.tar.gz"
download "${base}/${asset}.tar.gz.sha256sum" "/tmp/${asset}.sha256"
expected="$(awk 'NR==1 {print $1}' "/tmp/${asset}.sha256")"
actual="$(sha256sum "/tmp/${asset}.tar.gz" | awk '{print $1}')"
test "$expected" = "$actual"
# Piping tar into head closes stdout early. GNU tar then exits 2, and pipefail fails the step.
tar -tzf "/tmp/${asset}.tar.gz" > "/tmp/${asset}.list"
dir="$(head -1 "/tmp/${asset}.list" | cut -d/ -f1)"
tar -xzf "/tmp/${asset}.tar.gz" -C /tmp
sudo install -m 755 "/tmp/${dir}/wasm-bindgen" /usr/local/bin/wasm-bindgen
wasm-bindgen --version
