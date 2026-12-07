#!/usr/bin/env bash
# Retries cover the delay before a just-published dependency shows up in the crates.io index.
set -euo pipefail
crate="$1"
attempt=1
while [ "${attempt}" -le 8 ]; do
  if cargo publish -p "${crate}" --locked; then
    exit 0
  fi
  echo "cargo publish ${crate} failed (attempt ${attempt}); waiting for the crates.io index"
  attempt=$((attempt + 1))
  sleep 20
done
exit 1
