# bnspell

Command-line Bengali spell checker. `cargo install bnspell-cli` installs the `bnspell` binary. Prebuilt archives for Linux, macOS, and Windows are on the [GitHub releases](https://github.com/habibium/bengali-spell-checker/releases) page.

The binary embeds the dictionary, so it works from any directory with no setup. To use a different one, pass a directory of `bn_BD.aff` and `bn_BD.dic` with `--dict` or `BNSPELL_DICT` (`--dict` wins). Optional files in that directory are `bn_BD.freq`, `bn_BD.variants`, `bn_BD.removals`, `bn_BD.names`, and `bn_BD.compounds`. The npm package `bengali-spell-checker` ships the same files in `dictionary/`, and `pnpm --filter bengali-spell-checker build:dictionary` writes them to `packages/bengali-spell-checker/dictionary` in a clone.

```sh
bnspell check notes.txt
bnspell check --json --strict < notes.txt
bnspell suggest বাংলাদেস
bnspell suggest --dict /path/to/dictionary বাংলাদেস
```

`check` reads a file, or stdin when the file is omitted or `-`. `suggest` prints one suggestion per line. `--strict` flags a widely used variant and suggests the Bangla Academy form.

`eval` and `corpus` score the dictionary. They expect this repository's layout (the package directory and its eval files), so they are for development rather than for a `cargo install` of the binary alone.

GPL-3.0-only. The embedded word list is built from the Bengali (Bangladesh) dictionary by Jacob Thomas, GPL-2.0-or-later. Its license files are in `dictionary/` of the `bengali-spell-checker` crate and in `licenses/bn_BD/` of each release archive.
