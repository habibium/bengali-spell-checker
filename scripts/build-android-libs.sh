#!/usr/bin/env bash
# Builds the JNI library for every CPU type the app ships, in the jniLibs layout.
# Usage: build-android-libs.sh <ndk dir> <output dir>
set -euo pipefail

ndk="$1"
out="$2"
root="$(cd "$(dirname "$0")/.." && pwd)"
# Keep in step with minSdk in apps/android/app/build.gradle.kts.
api=24
crate=bengali-spell-checker-android
lib=libbengali_spell_checker_android.so

bin="$(echo "$ndk"/toolchains/llvm/prebuilt/*/bin)"
test -x "$bin/clang" || { echo "no NDK toolchain in $ndk" >&2; exit 1; }

export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$bin/aarch64-linux-android$api-clang"
export CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER="$bin/armv7a-linux-androideabi$api-clang"
export CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER="$bin/x86_64-linux-android$api-clang"

# NDK 28 and later do this by default. Play rejects 64-bit libraries without it.
page_size="-C link-arg=-Wl,-z,max-page-size=16384"
export CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS="$page_size"
export CARGO_TARGET_X86_64_LINUX_ANDROID_RUSTFLAGS="$page_size"

targets=(
  aarch64-linux-android:arm64-v8a
  armv7-linux-androideabi:armeabi-v7a
  x86_64-linux-android:x86_64
)

cd "$root"
target_dir="${CARGO_TARGET_DIR:-$root/target}"
# shellcheck disable=SC2046
cargo build --locked --profile android -p "$crate" $(printf -- '--target %s ' "${targets[@]%%:*}")

for entry in "${targets[@]}"; do
  target="${entry%%:*}"
  abi="${entry##*:}"
  built="$target_dir/$target/android/$lib"
  if [[ "$abi" != armeabi-v7a ]]; then
    while read -r align; do
      if ((align < 16384)); then
        echo "$abi: $lib is aligned to $align, not to 16 KB pages" >&2
        exit 1
      fi
    done < <("$bin/llvm-readelf" -lW "$built" | awk '$1 == "LOAD" { print $NF }')
  fi
  mkdir -p "$out/$abi"
  cp "$built" "$out/$abi/$lib"
done
