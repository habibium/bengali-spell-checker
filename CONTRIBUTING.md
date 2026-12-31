# Contributing

This project is GPL-3.0-only.

In non-strict mode the checker accepts Bangla Academy spellings and the widely used variants listed in `packages/bengali-spell-checker/data/variants.txt`. Strict mode flags a variant, and a variant followed by a suffix when the Academy spelling with that same suffix is a real word (জানুয়ারীতে becomes জানুয়ারিতে). The first suggestion is the Academy form. Strict mode is on by default; every tool can turn it off.

## Setup

You need Node.js 24 (the version CI uses), pnpm 10 and stable Rust. The WebAssembly build also needs the `wasm32-unknown-unknown` target and `wasm-bindgen-cli` in the same version as the `wasm-bindgen` crate in `Cargo.lock`:

```sh
pnpm install
rustup target add wasm32-unknown-unknown
grep -A1 'name = "wasm-bindgen"' Cargo.lock
cargo install wasm-bindgen-cli --version VERSION --locked   # the version printed above
pnpm --filter bengali-spell-checker build:dictionary
pnpm --filter browser-extension exec playwright install chromium firefox
```

The last command downloads the browsers that the extension tests in `pnpm test` use.

## What to change

Open the GitHub issue form that matches the case. Include the word, an example sentence, what should happen, and a source.

To fix it yourself, edit the word lists. The `data/` paths below are in `packages/bengali-spell-checker`, and [data/README.md](packages/bengali-spell-checker/data/README.md) describes every list.

A correct word was flagged. Add it to `data/additions.txt`, one word per line. End the line with `/noun` when the word takes the usual noun endings.

A wrong word was accepted. Add it to `data/removals.txt`. A line that is just the word forbids that surface form. A line `word/stem` removes that stem from the dictionary, so every affixed form of it disappears too. If another list also adds the word, it comes back with only that list's flags, which is how to clear a wrong affix class from a source entry.

An older spelling should stay accepted, and strict mode should suggest the Academy form. Add `variant<TAB>standard` to `data/variants.txt`. The variant may end with `/noun`. The standard is the Academy spelling, with no flag. If strict mode reads a standard word as a variant plus a suffix (দেয়াল as দেয়া + ল), add the word on both sides: `দেয়াল<TAB>দেয়াল`.

A name is missing. Add the base form to `data/names.txt`, with `/noun` when it takes noun endings.

A foreign word written in Bengali is missing. Add the common spelling to `data/loanwords.txt`, with `/noun` when it takes noun endings.

A suggestion is wrong. Open an issue with the misspelling, the suggestion you got, and the one you expected. Do not edit the word lists for that.

The source is a Bangla Academy dictionary entry, or the spelling as used in a major newspaper. Reviewers who know Bengali spelling approve changes to these files.

## Checks

From the repository root, after the setup above:

```sh
pnpm --filter bengali-spell-checker check:data
pnpm test
cargo fmt --all --check
cargo clippy --all-targets -- -D warnings
cargo test
pnpm eval
cargo run -p bnspell-cli -- eval
```

`check:data` rejects a bad line, a word that is not already NFC, a joiner character (it prints the fixed form), a duplicate, a word that is both added and removed, an added word the dictionary still rejects, and a removal the dictionary still accepts.

A change under `data/` or `dictionaries/` also changes the dictionary that the Rust binaries embed. Run `pnpm --filter bengali-spell-checker build:dictionary` (`pnpm eval` runs it too) and commit the updated files in `crates/bengali-spell-checker/dictionary`. CI rebuilds the dictionary and fails when that directory differs.

If the dictionary or the engine changed, put the new `pnpm eval` and `bnspell eval` numbers in the pull request. `pnpm` 10 takes script arguments directly, with no `--` before them. The `--` in the `cargo run` line belongs to Cargo.

## Commit messages

Write commit messages as [Conventional Commits](https://www.conventionalcommits.org/), for example `fix(dictionary): accept নিউক্লাইড`. The changelog is generated from them, and a commit in another form is left out of it.

CI rejects a commit message that credits an AI tool, such as a `Co-authored-by` line for one or a "Generated with" line.
