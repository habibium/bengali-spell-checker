# Comparing Bengali spell checkers

This directory runs the spell checkers that can be executed offline on the same inputs as `pnpm eval`. Downloads, builds, and virtual environments stay in `cache/`, which is gitignored. Nothing third-party is committed.

```sh
pnpm --filter bengali-spell-checker build:dictionary
pnpm --filter bengali-spell-checker build:wasm
PYTHON=/path/to/python3.12 pnpm exec tsx packages/bengali-spell-checker/eval/compare/run.ts
```

`PYTHON` must be CPython 3.12 on Linux x86_64. The Python wheels in `pins.json` are the manylinux wheels for that interpreter. The machine also needs `python3` (used with `-I` for archive extraction and for libhunspell), gcc, make, and Node 20 or newer. System Hunspell is the installed libhunspell, the same library as the `hunspell` binary. GNU Aspell is built from the pinned tarball into the cache because it is not assumed to be installed.

`--only=bnspell,aspell` scores a subset. Engine ids are `bnspell`, `bnspell-strict`, `hunspell-jacob`, `hunspell-libreoffice`, `hunspell-ankur`, `aspell`, `bnlp`, `bhashabid`, and `cspell`.

`--lists` rescores only the Wiktionary word lists and keeps the other numbers of the previous run.

`forms.ts <aff> <dic>` counts the word forms Hunspell accepts from a dictionary. It takes about two minutes and 1 GB of memory.

The script prints its tables and writes the same text to `cache/results.md`. The published copy is the comparison section of `BENCHMARKS.md`.

## What is measured

Every word is passed through `normalize` from the package before any checker sees it. Suggestions are passed through the same function before they are compared with the correction. Each checker is asked for 10 suggestions. A fix counts as first only when that normalized list starts with the correction, and as top 5 when the correction is among the first five. Suggestion time is the checker's own call, after one discarded warmup, and only for misspellings that checker flagged. The median and the 95th percentile use the same rank as `eval/run.ts`: the sorted sample at `floor(n * p)`.

False positives use `tokenize` on `eval/data/correct-text.txt` and `eval/data/informal-text.txt`. Each token is a false positive when the checker rejects it.

Complex-word pairs are the 604 lines in `complex-words.txt`. Wikipedia pairs are the 410 rows in `eval/data/wiki-typos.tsv`; the held-out half uses the same split as `eval/run.ts`. `wiktionary-proper-nouns.txt` and `wiktionary-english-loanwords.txt` in `eval/data` are the single-word titles of two Wiktionary categories, scored by how many words each checker accepts. The complex-word list was used while this dictionary was built, so it favours bnspell. The Wikipedia list is the fairer comparison.

## Checkers that are run

Versions and checksums are in `pins.json`. Each download is written into its own new directory and kept only when the SHA-256 matches.

- **bnspell** and **bnspell strict**. The built dictionary through `loadSpellChecker`. This is the WebAssembly build of the Rust core, the same engine as the "Built dictionary, Rust engine" column of `pnpm eval`. Strict mode flags variants.
- **Hunspell, Jacob 2022**. libhunspell with `dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01` (version 0.01, 2022-08-02, GPL-2.0-or-later). The Firefox add-on "BCM Bengali (Bangladesh) Spellchecker" 1.0.1 is downloaded and checked. Its aff and dic are the same bytes, so it is not scored again. The add-on listing says GPL-2.0-only; the `Copyright` file in the dictionary says version 2 or any later version.
- **Hunspell, LibreOffice**. The `bn_BD` files at LibreOffice/dictionaries commit `6f1303d9eb03d1d6e0f8dcbfa9c007e651a932ea` (2025-10-23, GPL-2.0-or-later). The dic file is the same as the 2022 dictionary. The aff file adds an `ICONV` fold from decomposed য় to precomposed য় and changes some affix-header line endings. LibreOffice uses this dictionary for both bn_BD and bn_IN. The separate `bn_IN` files were removed in commit `1d83225` (2025-05-10) because they were copies.
- **Hunspell, Ankur**. Firefox add-on "Bengali (Bangladesh) Dictionary" 0.9b.2resigned1 (listing updated 2024-04-25; the dictionary readme says version 0.09b, 2016-04-18). About 503,573 word-list entries and no affix rules. The readme says the list is based on the Aspell word list by Dr. Abhijit Das and Taneem Ahmed and was extended by the Ankur group. GPL-2.0-or-later in the add-on's Copyright file; the listing says GPL-2.0-only.
- **Aspell bn**. GNU Aspell 0.60.8.3 (LGPL-2.1, the tarball's `COPYING`) and the Bengali dictionary aspell6-bn 0.01.1-1 (2004-08-24, GPL-2.0-or-later), the Ankur/Bengali Linux word list.
- **BNLP**. `bnlp-toolkit` 4.4.1 (MIT) and `BengaliSpellChecker`, SymSpell via symspellpy 6.10.2 (MIT). The default dictionary shipped in that release is a few hundred hand-written words plus the package's stopword list, not a full lexicon. Importing the package looks for NLTK's `punkt` tokenizer and would otherwise download it. The harness installs the pinned `punkt.zip` from the NLTK data repository first. The spell checker itself uses its basic tokenizer, not that sentence model.
- **bhashabid**. 1.0.1 (MIT), published 2026-11-15. `is_known` and `suggest_corrections` on the packaged lexicon. That lexicon is 78,737 lines and 78,584 of them are stems from the Jacob `bn_BD` dictionary with the affix flags removed, so this is not an independent word list. The package's MIT notice does not replace the dictionary's GPL. Suggestions only consider words whose length differs by at most one, and `is_known` also accepts a stem plus a productive suffix or a split compound.
- **cspell bn**. cspell 10.7.0 (MIT) with `@cspell/dict-bn` 1.0.6 (GPL-3.0-only). The dictionary is a trie built from `BengaliWordList_439.txt` in MinhasKamal/BengaliDictionary (GPL-3.0-only). The harness turns off cspell's default English configuration and asks only this trie for 10 suggestions, without extra tie results. cspell is a source-code checker; it has no Bengali affix rules.

Google Docs and Microsoft Word are not called. Their terms do not allow scraping the proofing service. `manual-protocol.md` is the hand procedure.

## Not run

- Avro Keyboard and OpenBangla (`riti`, `upodesh`) suggest Bengali words from Latin phonetic keystrokes. They are not checkers for text that is already in Bengali script.
- Upstream `pyspellchecker` has no Bengali frequency list. The one-star `bengali_pyspellchecker` fork is not a maintained release.
- The typo-js, hunspell-asm, and hunspell-wasm placeholders that used to sit in this section of `BENCHMARKS.md` are JavaScript Hunspell ports, not other Bengali dictionaries. This harness replaces that section.
