# Benchmarks

## Accuracy and speed

Run with `pnpm eval` from the repo root (`pnpm eval --verbose` from `packages/bengali-spell-checker` also lists the failing words). It builds the dictionary, then compares:

- **Source dictionary, raw input**: `dictionaries/bn_BD.Jacob-Thomas…` loaded into nspell as-is, the way the web demo worked before normalization.
- **Built dictionary, Rust engine**: the output of `build:dictionary`, queried through `createSpellChecker`. That function runs the Rust core (spellbook) compiled to WebAssembly. This is the default policy: Bangla Academy spellings and the widely used variants in `data/variants.txt`.
- **Built dictionary, strict**: the same checker with strict mode on. A variant, including a variant plus a suffix, is flagged, and the first suggestion is the Academy form.

`bnspell eval` prints the default and strict scores for that built dictionary.

Test data:

- `packages/bengali-spell-checker/complex-words.txt`: 604 unique single-word `misspelling - correction` pairs. The pairs were AI-generated, not collected from real writing; wrong or reversed answers were corrected by hand. Some dictionary fixes were found through this list, so the Wikipedia pairs below are the fairer measure.
- `packages/bengali-spell-checker/eval/data/wiki-typos.tsv`: 415 real misspelling/correction pairs from Bengali Wikipedia spelling fixes. Each pair counts once. The revision count in the file is not a weight. "Among caught" uses only the misspellings the checker flagged.
- `packages/bengali-spell-checker/eval/data/correct-text.txt`: 40 sentences of correctly spelled modern Bengali, reviewed by a native speaker; every flagged word is a false positive.
- `packages/bengali-spell-checker/eval/data/informal-text.txt`: one social-media post in informal Bangladeshi spelling, with colloquial futures and loanwords kept; every flagged word is a false positive.

Suggestions are compared after normalization, so the raw dictionary is not penalized for suggesting precomposed ড় ঢ় য়.

Results from 2026-12-03 (nspell 2.1.5 for the source column, Rust core via WebAssembly for the built columns, Node 24.20.0, Linux). This `build:dictionary` run wrote 100,907 entries, after `data/loanwords.txt`.

| Metric | Source dictionary, raw input | Built dictionary, Rust engine | Built dictionary, strict |
|---|---|---|---|
| Correct spelling accepted (604 pairs) | 85.8% | 100.0% | 100.0% |
| Misspelling caught | 91.1% | 90.1% | 97.2% |
| Right fix is the first suggestion | 60.8% | 74.5% | 82.1% |
| Right fix in the top 5 | 67.4% | 82.9% | 90.4% |
| False positives on formal text (294 words) | 17.0% (50) | 0.0% (0) | 0.0% (0) |
| False positives on informal text (127 words) | 18.9% (24) | 0.0% (0) | 0.0% (0) |
| Dictionary load | 3.2 s | 0.2 s | — |
| Heap after load | 379 MB | 0 MB | — |
| Check, per word | 0.1 µs | 2.4 µs | 3.3 µs |
| Suggest, median / p95 | 2 / 233 ms | 34 / 117 ms | 32 / 116 ms |

Real typos (Wikipedia), 415 pairs. Both columns are the built dictionary. Default is the usual policy; strict flags variants.

| Metric | Default | Strict |
|---|---|---|
| Misspelling caught | 75.9% | 90.6% |
| Right fix is the first suggestion | 70.4% | 84.1% |
| Right fix in the top 5 | 72.8% | 86.7% |
| Right fix is the first suggestion, among caught | 92.7% | 92.8% |
| Right fix in the top 5, among caught | 95.9% | 95.7% |
| Suggest, median / p95 | 40 / 140 ms | 39 / 138 ms |

Ten future-tense conditions in the source affix file are missing an opening bracket (`^য়া]া` instead of `[^য়া]া`); the dictionary build repairs that typo before rewriting conditions.

The system `hunspell` binary (1.7.5) on the formal text: 45 words flagged with the source dictionary, 1 (কিনে) with an earlier built dictionary. This eval flagged none.

The built column's heap figure is the V8 heap after a garbage collection. The word list lives in WebAssembly memory, so that delta rounds to 0. The WebAssembly module is 639,565 bytes, 214,029 bytes gzipped, before `wasm-opt` (binaryen was not installed). spellbook's n-gram pass walks a hash table; the checker builds it with a fixed seed, so suggestion order no longer changes between processes. `bnspell eval` on the same dictionary scored the first suggestion at 74.5% (strict 82.1%) and the top 5 at 82.9% (strict 90.4%). Native suggest was 30.4 ms median and 80.5 ms p95 in default mode, and 27.9 ms median and 81.8 ms p95 in strict mode. Dictionary load was 0.114 s, and RSS grew by 18,665,472 bytes (high-water mark 28,680,192). On the 415 Wikipedia pairs, `bnspell eval` scored the first suggestion at 70.4% (strict 84.1%) and the top 5 at 72.8% (strict 86.7%). Native suggest there was 34.0 ms median and 97.5 ms p95 in default mode, and 32.7 ms median and 99.8 ms p95 in strict mode.

Strict mode caught 43 misspellings the default policy accepts, so misspelling-caught rises from 90.1% to 97.2%. Every listed correction in `complex-words.txt` is accepted in both modes.

Known weaknesses: 9.9% of the `complex-words.txt` misspellings are accepted by default (affix overgeneration, or the misspelling is itself a dictionary entry). Strict mode still accepts 2.8%. On the Wikipedia pairs, default mode accepts 24.1% and strict mode 9.4%. In the training half, the largest group of those accepted misspellings is an ী/ি swap. A restored hasant, a রেফ, a doubled consonant, or an Avro/Bijoy key slip outranks a frequent unrelated edit, but two repairs in the same tier are still ordered by Wikipedia frequency. The runtime engine does not expand every affixed form at load time.

## Engine comparison (not measured yet)

### 1. typo-js

| Bundle size | t1  | t2  | t3  | t4  | t5  |
| ----------- | --- | --- | --- | --- | --- |

### 2. hunspell-asm

| Bundle size | t1  | t2  | t3  | t4  | t5  |
| ----------- | --- | --- | --- | --- | --- |

### 3. hunspell-wasm

| Bundle size | t1  | t2  | t3  | t4  | t5  |
| ----------- | --- | --- | --- | --- | --- |

### 4. hunspell-wasm-latest

| Bundle size | t1  | t2  | t3  | t4  | t5  |
| ----------- | --- | --- | --- | --- | --- |
