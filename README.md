<img src="docs/banner.jpg" alt="Bengali Spell Checker (বাংলা বানান যাচাই): an editor underlines the misspelled শুন্য and suggests শূন্য">

# bengali-spell-checker

[![CI](https://github.com/habibium/bengali-spell-checker/actions/workflows/ci.yml/badge.svg)](https://github.com/habibium/bengali-spell-checker/actions/workflows/ci.yml)
[![License: GPL-3.0-only](https://img.shields.io/badge/License-GPL--3.0--only-blue.svg)](LICENSE)

bengali-spell-checker is a free, open-source, offline spell checker for Bengali as written in Bangladesh and West Bengal. It uses a dictionary and word-formation rules, not AI, and [checks 10,000 words in about 0.1 seconds](BENCHMARKS.md#speed-in-a-browser). Bangla Academy spelling is the standard. The project is in beta. The Rust library drives the `bnspell` command and the HTTP API, and it is compiled to WebAssembly for the npm package, the VS Code extension, the browser extension, and the web editor.

## Demo

Try the web editor at https://bnspell.habibium.com/editor/ (nothing you type leaves your browser). The website, https://bnspell.habibium.com, is in English, with Bengali pages under [/bn/](https://bnspell.habibium.com/bn/), and has a guide for each tool.

![The web editor with two misspellings underlined and the suggestions for one of them open](docs/screenshot.png)

## Spelling

Strict mode is on by default in every tool. It flags the widely used variants in [`packages/bengali-spell-checker/data/variants.txt`](packages/bengali-spell-checker/data/variants.txt), and a variant plus a suffix when the Academy spelling with that suffix is a real word. The first suggestion is the Academy form: `জানুয়ারী` suggests `জানুয়ারি`, and `জানুয়ারীতে` suggests `জানুয়ারিতে`. Non-strict mode accepts Bangla Academy spellings and those variants. To opt out, pass `--no-strict` to `bnspell`, `strict: false` to the npm package or the HTTP API, or call `set_strict(false)` in Rust; set `bengaliSpellChecker.strict` to `false` in VS Code; or turn off the Strict switch in the web editor or the browser extension.

The checker normalizes text to NFC before lookup. It folds ত + hasant + ZWJ, and a word-final ত্ that is not a conjunct, to ৎ; drops nukta except on ড, ঢ, and য (so ড়, ঢ়, and য় stay decomposed); and removes ZWJ, ZWNJ, zero-width space, and the byte-order mark.

## Install and usage

| To use it in | Get it from |
| --- | --- |
| JavaScript | [npm](https://www.npmjs.com/package/bengali-spell-checker) |
| Rust | [crates.io](https://crates.io/crates/bengali-spell-checker) |
| A terminal | `cargo install bnspell-cli`, or a binary from [GitHub Releases](https://github.com/habibium/bengali-spell-checker/releases/latest) |
| Any language, over HTTP | The [public API](https://bnspell-api.habibium.com/docs), or your own copy of `ghcr.io/habibium/bnspell-api` |
| VS Code and compatible editors | [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=habibium.bengali-spell-checker-vscode) or [Open VSX](https://open-vsx.org/extension/habibium/bengali-spell-checker-vscode) |
| Chrome, Edge and Firefox | [Chrome Web Store](https://chromewebstore.google.com/detail/nnpoakadoihmnpnnnomhncmoojahdale), [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mhfggockoillndmcnlleeemchpbedgnn) or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/bengali-spell-checker/) |
| LibreOffice, Hunspell and other programs | Dictionary files from [GitHub Releases](https://github.com/habibium/bengali-spell-checker/releases/latest); see [Dictionary for other software](#dictionary-for-other-software) |

Each release updates all of these under one version number. [CHANGELOG.md](CHANGELOG.md) lists what changed.

From a clone, run `pnpm install`, then build the dictionary before you use the JavaScript package or run its tests. The build writes `packages/bengali-spell-checker/dictionary` and refreshes the copy in `crates/bengali-spell-checker/dictionary` that the Rust binaries embed. Commit that copy when it changes; CI fails when it does not match the build.

```sh
pnpm --filter bengali-spell-checker build:dictionary
```

Among its output is a line like this:

```
dictionary: 87640 entries -> 102023 (7526 duplicates merged, 484 rejected, 764 unknown flags dropped)
```

The JavaScript package also needs its WebAssembly file: `pnpm --filter bengali-spell-checker build:wasm`. [CONTRIBUTING.md](CONTRIBUTING.md#setup) lists the tools that needs.

Node.js 20.11 or newer is required for the JavaScript package. This repository uses pnpm 10.

### npm

```sh
npm install bengali-spell-checker
```

Node. `loadSpellChecker` reads the dictionary shipped in the package and initializes the packaged WebAssembly. `suggest` defaults to 8 suggestions. `check` returns UTF-16 offsets into the original string and does not include suggestions.

```js
import { loadSpellChecker } from "bengali-spell-checker/node";

const checker = await loadSpellChecker();
console.log(checker.correct("ঢাকা"));
console.log(checker.suggest("বাংলাদেস", 5));
console.log(checker.check("ঢাকা শহরে বাংলাদেস।"));
console.log(checker.suggest("জানুয়ারী", 5));
checker.setStrict(false);
console.log(checker.correct("জানুয়ারী"));
```

```
true
[ 'বাংলাদেশ', 'বাংলাদের' ]
[ { word: 'বাংলাদেস', start: 10, end: 18 } ]
[ 'জানুয়ারি' ]
true
```

`createSpellChecker({ aff, dic, freq, variants, removals, names, compounds }, options)` builds a checker from dictionary strings. `options.strict` defaults to `true`; `false` starts in non-strict mode. `loadSpellChecker` takes the same options. `add(word)` and `remove(word)` change the running checker.

Browser. Serve the package's `dictionary/` and `wasm/` directories. `bn_BD.aff` and `bn_BD.dic` are required. `bn_BD.freq`, `bn_BD.variants`, `bn_BD.removals`, `bn_BD.names`, and `bn_BD.compounds` are used when those URLs respond. Pass the WebAssembly file; without it, loading throws `WebAssembly module is not initialized`.

```js
import { loadSpellChecker } from "bengali-spell-checker";

const checker = await loadSpellChecker("/dictionary/", {
  wasm: "/wasm/bengali_spell_checker_wasm_bg.wasm",
});
```

### Rust

```sh
cargo add bengali-spell-checker
```

From a clone, depend on `crates/bengali-spell-checker`. `SpellChecker::new` returns `Result<SpellChecker, bengali_spell_checker::Error>`. Read `bn_BD.aff` and `bn_BD.dic` from the built dictionary directory, and pass the other tables when those files are present.

```rust
use bengali_spell_checker::SpellChecker;

let mut checker = SpellChecker::new(&aff, &dic)?
    .with_frequencies(&freq)
    .with_variants(&variants)
    .with_removals(&removals)
    .with_names(&names)
    .with_compounds(&compounds);

checker.correct("ঢাকা");
checker.suggest("বাংলাদেস", 5);
checker.set_strict(false); // strict mode is the default
```

`suggest` returns nothing when the word is already accepted or when `limit` is 0.

The `embedded-dictionary` feature compiles the built dictionary into the library (about 6 MB) and adds `SpellChecker::embedded()`, which loads it with every table:

```sh
cargo add bengali-spell-checker --features embedded-dictionary
```

```rust
let checker = bengali_spell_checker::SpellChecker::embedded()?;
```

### Command line

`cargo install bnspell-cli` installs the `bnspell` binary, and each GitHub release has prebuilt archives for Linux, macOS, and Windows. From a clone, `cargo run -p bnspell-cli --` takes the same arguments after `--`. The binary embeds the dictionary, so it works from any directory with no setup. `--dict DIR` or `BNSPELL_DICT` points it at another directory of `bn_BD.aff`, `bn_BD.dic`, and the optional tables.

`check` reads a file, or stdin when the file is omitted or `-`. The columns are the word, byte start, byte end, UTF-16 start, UTF-16 end, then up to five suggestions.

```sh
printf '%s\n' 'ঢাকা শহরে বাংলাদেস।' | bnspell check
```

```
বাংলাদেস	26	50	10	18	বাংলাদেশ	বাংলাদের			
```

```sh
printf '%s\n' 'ঢাকা শহরে বাংলাদেস।' | bnspell check --json
```

```
{"word":"বাংলাদেস","start":26,"end":50,"start_utf16":10,"end_utf16":18,"suggestions":["বাংলাদেশ","বাংলাদের"]}
```

```sh
printf '%s\n' 'জানুয়ারী মাসে ঢাকা শহরে বাংলাদেস।' | bnspell check
```

```
জানুয়ারী	0	27	0	9	জানুয়ারি				
বাংলাদেস	67	91	25	33	বাংলাদেশ	বাংলাদের			
```

```sh
bnspell suggest বাংলাদেস --limit 5
```

```
বাংলাদেশ
বাংলাদের
```

```sh
bnspell suggest জানুয়ারী --limit 5
```

```
জানুয়ারি
```

`suggest` prints nothing when the word is accepted. The default limit is 8. `check`, `suggest` and `corpus` run in strict mode; `--no-strict` accepts widely used variants. `--strict` is still accepted.

`bnspell eval` prints markdown tables for non-strict and strict mode, for the complex-words list and the Wikipedia typos. `bnspell corpus DIR` counts misspellings in `.txt` files under a directory; `--out FILE` writes a TSV.

### HTTP API

A free public instance runs at https://bnspell-api.habibium.com, with an interactive reference at https://bnspell-api.habibium.com/docs. Any website may call it. It allows 30 requests a minute and 3000 a day per client, and `text` up to 20000 characters; responses carry `RateLimit` and `RateLimit-Policy` headers, and a 429 or 503 carries `Retry-After`. For bulk or heavier use, run your own copy.

Start the server from a clone. `PORT` defaults to 8787 and `HOST` to `0.0.0.0`. The binary embeds the dictionary; `BNSPELL_DICT` loads a dictionary directory instead.

```sh
cargo run -p bnspell-api
```

Docker. The image builds the dictionary itself, so a clean clone is enough. `ghcr.io/habibium/bnspell-api:latest` is the same image, prebuilt.

```sh
docker build -f crates/bnspell-api/Dockerfile -t bnspell-api .
docker run --rm -p 8787:8787 bnspell-api
```

`GET /docs` is the API reference and `GET /openapi.json` the OpenAPI 3.1 document. `GET /health` and `GET /api/health` return `{"ready":true}`.

`POST /api/check` takes JSON. `text` is a string of at most 100000 UTF-16 code units by default. `suggestions` is an optional boolean and defaults to true. `strict` is an optional boolean and defaults to true; `false` accepts widely used variants. `limit` is an optional integer from 1 to 20 and defaults to 5. Offsets in the response are UTF-16.

```sh
curl -s -H 'content-type: application/json' \
  --data '{"text":"ঢাকা শহরে বাংলাদেস।","limit":5}' \
  http://127.0.0.1:8787/api/check
```

```json
{"misspellings":[{"word":"বাংলাদেস","start":10,"end":18,"suggestions":["বাংলাদেশ","বাংলাদের"]}]}
```

`GET /api/suggest` takes `word`. `limit` is the same range as on `/api/check`. `strict` is the query value `true` or `false` and defaults to true.

```sh
curl -s -G --data-urlencode 'word=জানুয়ারী' \
  --data-urlencode 'limit=5' \
  http://127.0.0.1:8787/api/suggest
```

```json
{"word":"জানুয়ারী","correct":false,"suggestions":["জানুয়ারি"]}
```

See [crates/bnspell-api/README.md](crates/bnspell-api/README.md) for the route details, the rate limits and their environment variables, and deployment behind a proxy.

### VS Code

Install it from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=habibium.bengali-spell-checker-vscode) or [Open VSX](https://open-vsx.org/extension/habibium/bengali-spell-checker-vscode).

To install a local build from this repository:

```sh
pnpm --filter bengali-spell-checker-vscode build
pnpm --filter bengali-spell-checker-vscode package
code --install-extension apps/vscode/bengali-spell-checker-vscode-*.vsix
```

`package` runs `vsce package` in `apps/vscode` and puts the version in the file name. Checking is offline. Strict mode is the setting `bengaliSpellChecker.strict`, on by default. See [apps/vscode/README.md](apps/vscode/README.md).

### Browser extension

The extension for Chrome, Edge and Firefox checks Bengali in text boxes and rich editors on every website, fully offline. Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/nnpoakadoihmnpnnnomhncmoojahdale), [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mhfggockoillndmcnlleeemchpbedgnn) or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/bengali-spell-checker/). The browser keeps it up to date.

To build it from a clone:

```sh
pnpm --filter browser-extension build
```

In Chrome or Edge, open `chrome://extensions` (or `edge://extensions`), turn on Developer mode, click "Load unpacked" and choose `apps/browser-extension/dist/chrome`. In Firefox, open `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on" and choose `apps/browser-extension/dist/firefox/manifest.json`. See [apps/browser-extension/README.md](apps/browser-extension/README.md) for permissions and supported editors.

### Dictionary for other software

Each GitHub release has the dictionary in formats other programs read. [docs/dictionary-install.md](docs/dictionary-install.md) explains how to install them on each system.

| File | For |
| --- | --- |
| `bn_BD-hunspell.zip` | `bn_BD.aff` and `bn_BD.dic` for Hunspell: macOS, Linux, Firefox, and other Hunspell programs |
| `bn_BD.oxt` | LibreOffice 7 or newer, as an extension |
| `bn_BD-words.zip` | Plain word lists, one word per line, most frequent first |

To build them from a clone (this needs Rust and `wasm-bindgen`, like `pnpm eval`):

```sh
pnpm export:dictionary --out dist/dictionary
python3 -I packages/bengali-spell-checker/scripts/check-export.py dist/dictionary
```

The second command needs `hunspell`. The export also writes `bn_BD-firefox-unsigned.xpi`, which Firefox installs only after Mozilla signs it.

The Hunspell files are a translation of the engine. They take compounds, removals and input normalization from the engine, but Hunspell cannot rank suggestions by frequency and has no strict mode.

## Accuracy

Numbers below are from 2026-12-26, copied from [BENCHMARKS.md](BENCHMARKS.md). The 604 complex-words pairs were generated and then corrected by hand, and some dictionary fixes were found from that list. The 410 Wikipedia pairs are spelling fixes from articles, counted once each.

complex-words, 604 pairs:

| Metric | Non-strict | Strict |
| --- | --- | --- |
| Correct spelling accepted | 100.0% | 100.0% |
| Misspelling caught | 91.1% | 98.2% |
| Right fix is the first suggestion | 76.5% | 83.3% |
| Right fix in the top 5 | 84.3% | 91.6% |
| False positives on formal text (294 words) | 0.0% (0) | 0.0% (0) |
| False positives on informal text (127 words) | 0.0% (0) | 0.0% (0) |
| False positives on science text (10,603 words) | 4.6% (491) | 4.7% (499) |

Wikipedia typos, 410 pairs:

| Metric | Non-strict | Strict |
| --- | --- | --- |
| Misspelling caught | 78.3% | 93.4% |
| Right fix is the first suggestion | 72.9% | 87.6% |
| Right fix in the top 5 | 75.4% | 90.5% |

The science text comes from Bengali Wikipedia articles, with misspellings corrected. The words flagged there are mostly technical terms that are not in the dictionary.

[BENCHMARKS.md](BENCHMARKS.md#engine-comparison) also compares seven other Bengali checkers on the same words. On 198 real typos that were never used to improve this dictionary, the right fix comes first this often:

| Checker | Right fix first |
| --- | --- |
| Bengali Spell Checker | 85.4% |
| LibreOffice's dictionary | 68.2% |
| Firefox's dictionary add-on | 63.6% |
| bhashabid | 48.5% |
| GNU Aspell | 30.3% |
| Ankur's dictionary | 26.8% |
| cspell | 18.7% |
| BNLP | 6.6% |

The dictionary accepts 7.6 million word forms, against 3.6 million in LibreOffice's and 3.7 million in the Firefox add-on's. With strict mode turned off, it catches fewer of the 410 Wikipedia typos than Hunspell (78.3% against 89.3%), because it then accepts widely used variant spellings.

The checker does not detect real-word errors. In `সে তার বইটা পরে পড়ে। তাঁর কথা পরে বলব।` it accepts `তার` and `তাঁর`, and `পরে` and `পড়ে`. A name or an abbreviation that is not in the dictionary is flagged. Names and dotted abbreviations that are listed are accepted.

## Credits and licenses

The project license is [GPL-3.0-only](LICENSE).

The base dictionary is the Bengali (Bangladesh) spellchecking dictionary by Jacob Thomas, version 0.01 (2 August 2022), licensed GPL-2.0-or-later. Copyright © 2022 Jacob Thomas <jacob dot hosanna@gmail.com>. The [Copyright](dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01/Copyright) file is the license; [README-bn_BD.txt](dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01/README-bn_BD.txt) describes the dictionary. It was built for Bangla Academy rules and Prothom Alo practice. Source: http://banglatypefoundry.com/spellchecker/

The built dictionary is embedded in the `bnspell` and `bnspell-api` binaries. Its license files (`COPYING`, `Copyright`, `README-bn_BD.txt`) ship in `dictionary/` of the npm package and of the `bengali-spell-checker` crate, and in `licenses/bn_BD/` of each `bnspell` release archive, next to the project's `LICENSE`. The exported dictionary files (`bn_BD-hunspell.zip`, `bn_BD.oxt`, `bn_BD-words.zip`) carry the same files plus a `NOTICE.txt` that lists every source and its license.

Word frequencies in [word-frequency.tsv](packages/bengali-spell-checker/data/word-frequency.tsv) are derived from Bengali Wikipedia ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), using the dumps at https://dumps.wikimedia.org/bnwiki/. The built dictionary ships them as `bn_BD.freq`. [wiki-standard.txt](packages/bengali-spell-checker/data/wiki-standard.txt) lists standard spellings found from those frequencies and then reviewed. The typo set [wiki-typos.tsv](packages/bengali-spell-checker/eval/data/wiki-typos.tsv) is derived from Bengali Wikipedia revision history and is also CC BY-SA 4.0. The evaluation lists [wiktionary-proper-nouns.txt](packages/bengali-spell-checker/eval/data/wiktionary-proper-nouns.txt) and [wiktionary-english-loanwords.txt](packages/bengali-spell-checker/eval/data/wiktionary-english-loanwords.txt) are page titles from the English Wiktionary (CC BY-SA 4.0).

The name list [names.txt](packages/bengali-spell-checker/data/names.txt) has two parts. Lines above `# From Wikidata labels (CC0), filtered by Wikipedia frequency` are hand-reviewed. Lines below that marker are labels from [Wikidata](https://www.wikidata.org/), which are [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

[loanwords.txt](packages/bengali-spell-checker/data/loanwords.txt) is a curated list of foreign words in Bengali script, taken from Wikipedia frequency, news and blog text, and Bengali developer documentation.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

GitHub issue forms, in [`.github/ISSUE_TEMPLATE`](.github/ISSUE_TEMPLATE):

- [Correct word flagged](.github/ISSUE_TEMPLATE/correct-word-flagged.yml) — a word spelled correctly was marked wrong, or a word is missing.
- [Wrong word accepted](.github/ISSUE_TEMPLATE/wrong-word-accepted.yml) — a misspelling was treated as correct.
- [Bad suggestion](.github/ISSUE_TEMPLATE/bad-suggestion.yml) — the misspelling was found, but the suggestion is wrong.
- [Spelling policy question](.github/ISSUE_TEMPLATE/spelling-policy.yml) — whether a spelling is Academy standard, a variant, or a mistake.

## Layout

| Directory | What it contains |
| --- | --- |
| `apps/web` | Website and web editor (Bengali and English) |
| `apps/vscode` | VS Code extension |
| `apps/browser-extension` | Browser extension for Chrome, Edge and Firefox |
| `crates/bengali-spell-checker` | Rust library |
| `crates/bengali-spell-checker-wasm` | WebAssembly bindings |
| `crates/bnspell-cli` | `bnspell` command |
| `crates/bnspell-api` | HTTP API and Docker image |
| `packages/bengali-spell-checker` | npm package, word lists, and dictionary build |
| `dictionaries` | Upstream bn_BD Hunspell dictionary |
| `tools` | Scripts that rebuild Wikipedia frequencies, the typo set, and Wikidata names |
| `scripts` | Release scripts |
| `docs` | Dictionary install guide and design notes |
| `.github` | CI, release and deploy workflows, and issue forms |
