#!/usr/bin/env python3
"""Write the source archive AMO asks for, with build steps pinned to the tools of this build.

Usage: source-archive.py OUT.zip
Run it in the job that built the zips, so the recorded versions are the ones that made them.
"""

import pathlib
import platform
import re
import shutil
import subprocess
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[3]
PREFIX = "bengali-spell-checker/"


def output(*args: str) -> str:
    return subprocess.run(args, cwd=ROOT, check=True, text=True, capture_output=True).stdout.strip()


def os_name() -> str:
    release = pathlib.Path("/etc/os-release")
    if release.is_file():
        match = re.search(r'^PRETTY_NAME="?([^"\n]+)"?', release.read_text(encoding="utf-8"), re.M)
        if match:
            return f"{match.group(1)} ({platform.machine()})"
    return f"{platform.system()} ({platform.machine()})"


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(f"usage: {sys.argv[0]} OUT.zip")
    out = pathlib.Path(sys.argv[1]).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)

    rustc = output("rustc", "-V")
    toolchain = re.match(r"rustc (\S+)", rustc)
    if toolchain is None:
        sys.exit(f"cannot parse {rustc!r}")
    wasm_bindgen = output("wasm-bindgen", "--version").split()[-1]
    wasm_opt = output("wasm-opt", "--version") if shutil.which("wasm-opt") else None
    node = output("node", "--version").lstrip("v")
    pnpm = output("pnpm", "--version")
    commit = output("git", "rev-parse", "HEAD")
    version = output("node", "-p", "require('./apps/browser-extension/package.json').version")

    wasm_opt_step = (
        f"Install binaryen with `{wasm_opt}` on the PATH; `build:wasm` runs `wasm-opt -Oz` when it finds it."
        if wasm_opt
        else "Make sure `wasm-opt` is not on the PATH. This build did not run it, and `build:wasm` runs it whenever it finds it."
    )

    readme = f"""# Building the Firefox package from source

This archive is commit {commit} of https://github.com/habibium/bengali-spell-checker,
the source of Bengali Spell Checker {version}. Every tool below is open source and every
dependency comes from npm or crates.io through the lockfiles (`pnpm-lock.yaml`, `Cargo.lock`).

## What is generated

- `background.js`, `content.js`, `popup.js`, `options.js`, `engine/worker.js` (and `offscreen.js` for Chrome):
  bundled with esbuild from `apps/browser-extension/src`, not minified.
- `engine/bengali_spell_checker_wasm_bg.wasm`: the Rust crate `crates/bengali-spell-checker-wasm`,
  compiled to `wasm32-unknown-unknown` and processed by `wasm-bindgen`.
- `dictionary/bn_BD.*`: built by `packages/bengali-spell-checker/scripts/build-dictionary.ts` from
  `dictionaries/` and `packages/bengali-spell-checker/data/`.

## Environment used for the submitted package

- OS: {os_name()}
- Node.js {node}
- pnpm {pnpm} (the `packageManager` field of `package.json`)
- Rust: `{rustc}`, target `wasm32-unknown-unknown`, rustup profile `minimal`
- wasm-bindgen-cli {wasm_bindgen}
- wasm-opt: {wasm_opt or "not installed"}

## Steps

1. Install Node.js {node} and pnpm {pnpm}: `npm install -g pnpm@{pnpm}`.
2. Install Rust {toolchain.group(1)} with the minimal profile and the WebAssembly target:
   `rustup toolchain install {toolchain.group(1)} --profile minimal --target wasm32-unknown-unknown`
   then `rustup default {toolchain.group(1)}`.
   Do not add the `rust-src` component: with it, rustc embeds the toolchain's local path in the WASM.
3. Install wasm-bindgen-cli {wasm_bindgen}: `cargo install wasm-bindgen-cli --version {wasm_bindgen} --locked`.
4. {wasm_opt_step}
5. From the archive root, run `bash apps/browser-extension/scripts/release-build.sh`.
   It installs the npm dependencies with `--frozen-lockfile`, builds the dictionary and the WASM
   (with `--remap-path-prefix`, so local paths do not end up in the binary), then bundles both packages.

The unpacked Firefox package is `apps/browser-extension/dist/firefox/` and matches the submitted
files. The same build also writes `apps/browser-extension/dist/zip/bnspell-firefox.zip`.
"""

    with open(out, "wb") as archive:
        subprocess.run(
            ["git", "archive", "--format=zip", f"--prefix={PREFIX}", "HEAD"],
            cwd=ROOT,
            check=True,
            stdout=archive,
        )
    with zipfile.ZipFile(out, "a", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(f"{PREFIX}SOURCE-BUILD.md", readme)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
