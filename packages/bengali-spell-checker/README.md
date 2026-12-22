# bengali-spell-checker

Offline Bengali spell checker for Bangladesh and West Bengal Bengali. Bangla Academy spelling is the standard. The project is in beta. This package runs a Rust core compiled to WebAssembly, in Node and in the browser. The command-line tool, HTTP API, VS Code extension, browser extension, and [website](https://bnspell.habibium.com/en/) live in the [repository](https://github.com/habibium/bengali-spell-checker).

```sh
npm install bengali-spell-checker
```

Node.js 20.11 or newer. The package ships the built dictionary and the WebAssembly file.

## Node

`loadSpellChecker` reads the bundled dictionary and initializes the packaged WebAssembly. `suggest` defaults to 8 suggestions. An accepted word produces an empty list. `check` returns UTF-16 offsets into the original string and does not include suggestions. Call `suggest` on each `word` when you want them.

```js
import { loadSpellChecker } from "bengali-spell-checker/node";

const checker = await loadSpellChecker();
console.log(checker.correct("ঢাকা"));
console.log(checker.suggest("বাংলাদেস", 5));
console.log(checker.check("ঢাকা শহরে বাংলাদেস।"));
console.log(checker.correct("জানুয়ারী"));
console.log(checker.suggest("জানুয়ারী", 5));
checker.setStrict(false);
console.log(checker.correct("জানুয়ারী"));
```

```
true
[ 'বাংলাদেশ', 'বাংলাদের' ]
[ { word: 'বাংলাদেস', start: 10, end: 18 } ]
false
[ 'জানুয়ারি' ]
true
```

Strict mode is on by default: it flags widely used variants and puts the Bangla Academy form first. `setStrict(false)`, or `loadSpellChecker({ strict: false })`, accepts those variants.

## Browser

Import `bengali-spell-checker` (the `browser` export). Serve this package's `dictionary/` and `wasm/` directories. `bn_BD.aff` and `bn_BD.dic` are required. `bn_BD.freq`, `bn_BD.variants`, `bn_BD.removals`, `bn_BD.names`, and `bn_BD.compounds` are loaded when those URLs respond. Pass the WebAssembly file. If `wasm` is omitted and the module is not already initialized, loading throws `WebAssembly module is not initialized`.

```js
import { loadSpellChecker } from "bengali-spell-checker";

const checker = await loadSpellChecker("/dictionary/", {
  wasm: "/wasm/bengali_spell_checker_wasm_bg.wasm",
});
```

## Dictionary strings

`createSpellChecker` is exported from both entry points. `options.strict` defaults to `true`; pass `false` to start in non-strict mode. On Node, omit `options.wasm` to use the packaged module. In the browser, pass `options.wasm`.

```js
import { createSpellChecker } from "bengali-spell-checker/node";

const checker = await createSpellChecker(
  { aff, dic, freq, variants, removals, names, compounds },
  { strict: false },
);
```

| Method | Behavior |
| --- | --- |
| `correct(word)` | `true` when the normalized word is accepted |
| `suggest(word, limit = 8)` | Normalized suggestions, best first. Empty when the word is accepted or `limit` is 0 |
| `check(text)` | `{ word, start, end }` for each misspelling. `start` and `end` are UTF-16 offsets into `text` |
| `add(word)` | Accept a word for the lifetime of this checker |
| `remove(word)` | Reject the normalized surface form |
| `setStrict(strict)` | Flag variants and suggest the Bangla Academy form. On by default |

Non-strict mode accepts Bangla Academy spellings and the widely used variants shipped in `bn_BD.variants`. Strict mode, the default, flags a variant, and a variant plus a suffix when the Academy spelling with that suffix is a real word. The first suggestion is the Academy form.

The checker normalizes text to NFC before lookup. It folds ত + hasant + ZWJ, and a word-final ত্ that is not a conjunct, to ৎ; drops nukta except on ড, ঢ, and য (so ড়, ঢ়, and য় stay decomposed); and removes ZWJ, ZWNJ, zero-width space, and the byte-order mark.

The checker does not detect real-word errors (`তার` / `তাঁর`, `পরে` / `পড়ে`). A name or an abbreviation that is not in the dictionary is flagged.

## Credits and licenses

This package ships the dictionary, including `dictionary/Copyright`, `dictionary/COPYING`, and `dictionary/README-bn_BD.txt`. The package license is [GPL-3.0-only](https://github.com/habibium/bengali-spell-checker/blob/main/LICENSE).

The base dictionary is the Bengali (Bangladesh) spellchecking dictionary by Jacob Thomas, version 0.01 (2 August 2022), licensed GPL-2.0-or-later. Copyright © 2022 Jacob Thomas <jacob dot hosanna@gmail.com>. The [Copyright](https://github.com/habibium/bengali-spell-checker/blob/main/dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01/Copyright) file is the license; [README-bn_BD.txt](https://github.com/habibium/bengali-spell-checker/blob/main/dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01/README-bn_BD.txt) describes the dictionary. It was built for Bangla Academy rules and Prothom Alo practice. Source: http://banglatypefoundry.com/spellchecker/

Word frequencies in [word-frequency.tsv](https://github.com/habibium/bengali-spell-checker/blob/main/packages/bengali-spell-checker/data/word-frequency.tsv) are derived from Bengali Wikipedia ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), using the dumps at https://dumps.wikimedia.org/bnwiki/. The built dictionary ships them as `bn_BD.freq`. [wiki-standard.txt](https://github.com/habibium/bengali-spell-checker/blob/main/packages/bengali-spell-checker/data/wiki-standard.txt) lists standard spellings found from those frequencies and then reviewed. The typo set [wiki-typos.tsv](https://github.com/habibium/bengali-spell-checker/blob/main/packages/bengali-spell-checker/eval/data/wiki-typos.tsv) is derived from Bengali Wikipedia revision history and is also CC BY-SA 4.0.

The name list [names.txt](https://github.com/habibium/bengali-spell-checker/blob/main/packages/bengali-spell-checker/data/names.txt) has two parts. Lines above `# From Wikidata labels (CC0), filtered by Wikipedia frequency` are hand-reviewed. Lines below that marker are labels from [Wikidata](https://www.wikidata.org/), which are [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

[loanwords.txt](https://github.com/habibium/bengali-spell-checker/blob/main/packages/bengali-spell-checker/data/loanwords.txt) is a curated list of foreign words in Bengali script, taken from Wikipedia frequency, news and blog text, and Bengali developer documentation.

Report a wrong flag or a missing word with the issue forms listed in the repository [CONTRIBUTING.md](https://github.com/habibium/bengali-spell-checker/blob/main/CONTRIBUTING.md).
