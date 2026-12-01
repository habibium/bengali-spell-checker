# Benchmarks

## Accuracy and speed

Run with `pnpm eval` from the repo root (`pnpm eval --verbose` from `packages/bengali-spell-checker` also lists the failing words). It builds the dictionary, then compares:

- **Source dictionary, raw input**: `dictionaries/bn_BD.Jacob-Thomas…` loaded into nspell as-is, the way the web demo worked before normalization.
- **Built dictionary, Rust engine**: the output of `build:dictionary`, queried through `createSpellChecker`. That function runs the Rust core (spellbook) compiled to WebAssembly.

Test data:

- `packages/bengali-spell-checker/complex-words.txt`: 626 unique single-word `misspelling - correction` pairs. Some "corrections" are themselves wrong or disputed (for example শুন্য, শিক্ষাঙ্গণ, ধ্স, কাঙ্খিত, মহামারী, তফাৎ), so the "correct spelling accepted" ceiling is below 100%. Source and license of this file are not yet confirmed.
- `packages/bengali-spell-checker/eval/data/correct-text.txt`: 40 hand-written sentences of correctly spelled modern Bengali; every flagged word is a false positive.
- `packages/bengali-spell-checker/eval/data/informal-text.txt`: one social-media post in informal Bangladeshi spelling, with colloquial futures and loanwords kept; every flagged word is a false positive.

Suggestions are compared after normalization, so the raw dictionary is not penalized for suggesting precomposed ড় ঢ় য়.

Results from 2026-12-01 (nspell 2.1.5 for the source column, Rust core via WebAssembly for the built column, Node 24.20, Linux). This `build:dictionary` run wrote 80,932 stems.

| Metric | Source dictionary, raw input | Built dictionary, Rust engine |
|---|---|---|
| Correct spelling accepted (626 pairs) | 81.5% | 92.7% |
| Misspelling caught | 88.7% | 85.8% |
| Right fix is the first suggestion | 57.5% | 66.0% |
| Right fix in the top 5 | 63.9% | 73.0% |
| False positives on formal text (294 words) | 17.0% (50) | 0.0% (0) |
| False positives on informal text (127 words) | 18.9% (24) | 0.0% (0) |
| Dictionary load | 3.3 s | 0.1 s |
| Heap after load | 379 MB | 0 MB |
| Check, per word | 0.1 µs | 3.6 µs |
| Suggest, median / p95 | 2 / 299 ms | 34 / 106 ms |

Ten future-tense conditions in the source affix file are missing an opening bracket (`^য়া]া` instead of `[^য়া]া`); the dictionary build repairs that typo before rewriting conditions.

The system `hunspell` binary (1.7.5) on the formal text: 45 words flagged with the source dictionary, 1 (কিনে) with an earlier built dictionary. This run flagged none.

The built column's heap figure is the V8 heap after a garbage collection. The word list lives in WebAssembly memory, so that delta rounds to 0. The WebAssembly module is 600,891 bytes, 201,312 bytes gzipped, before `wasm-opt` (binaryen was not installed). spellbook's n-gram pass walks a hash table; the checker builds it with a fixed seed, so suggestion order no longer changes between processes. `bnspell eval` on the same dictionary, three times, scored the first suggestion at 66.0% and the top 5 at 73.0% every run. Native suggest was 29.4–29.7 ms median and 75.2–76.3 ms p95.

Known weaknesses: about 14% of misspellings are accepted (affix overgeneration, or the misspelling is itself a dictionary entry). Ranking uses a Wikipedia frequency table, but a frequent wrong one-edit can still outrank the intended word. The runtime engine does not expand every affixed form at load time.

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
