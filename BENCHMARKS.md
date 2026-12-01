# Benchmarks

## Accuracy and speed

Run with `pnpm eval` from the repo root (`pnpm eval --verbose` from `packages/bengali-spell-checker` also lists the failing words). It builds the dictionary, then compares:

- **Source dictionary, raw input**: `dictionaries/bn_BD.Jacob-Thomas…` loaded into nspell as-is, the way the web demo worked before normalization.
- **Built dictionary, Rust engine**: the output of `build:dictionary`, queried through `createSpellChecker`. That function runs the Rust core (spellbook) compiled to WebAssembly. This is the default policy: Bangla Academy spellings and the widely used variants in `data/variants.txt`.
- **Built dictionary, strict**: the same checker with strict mode on. A variant, including a variant plus a suffix, is flagged, and the first suggestion is the Academy form.

`bnspell eval` prints the default and strict scores for that built dictionary.

Test data:

- `packages/bengali-spell-checker/complex-words.txt`: 626 unique single-word `misspelling - correction` pairs. Some "corrections" are themselves wrong or disputed (for example শুন্য, শিক্ষাঙ্গণ, ধ্স, কাঙ্খিত, মহামারী, তফাৎ), so the "correct spelling accepted" ceiling is below 100%. The pairs were AI-generated, not collected from real writing.
- `packages/bengali-spell-checker/eval/data/correct-text.txt`: 40 sentences of correctly spelled modern Bengali, reviewed by a native speaker; every flagged word is a false positive.
- `packages/bengali-spell-checker/eval/data/informal-text.txt`: one social-media post in informal Bangladeshi spelling, with colloquial futures and loanwords kept; every flagged word is a false positive.

Suggestions are compared after normalization, so the raw dictionary is not penalized for suggesting precomposed ড় ঢ় য়.

Results from 2026-12-01 (nspell 2.1.5 for the source column, Rust core via WebAssembly for the built columns, Node 24.20.0, Linux). This `build:dictionary` run wrote 81,232 stems, after `data/loanwords.txt`.

| Metric | Source dictionary, raw input | Built dictionary, Rust engine | Built dictionary, strict |
|---|---|---|---|
| Correct spelling accepted (626 pairs) | 81.5% | 92.7% | 92.5% |
| Misspelling caught | 88.7% | 85.6% | 88.0% |
| Right fix is the first suggestion | 57.5% | 66.8% | 69.3% |
| Right fix in the top 5 | 63.9% | 73.0% | 75.4% |
| False positives on formal text (294 words) | 17.0% (50) | 0.0% (0) | 0.0% (0) |
| False positives on informal text (127 words) | 18.9% (24) | 0.0% (0) | 0.0% (0) |
| Dictionary load | 3.3 s | 0.1 s | — |
| Heap after load | 379 MB | 0 MB | — |
| Check, per word | 0.1 µs | 2.8 µs | 3.4 µs |
| Suggest, median / p95 | 2 / 302 ms | 33 / 114 ms | 32 / 114 ms |

Ten future-tense conditions in the source affix file are missing an opening bracket (`^য়া]া` instead of `[^য়া]া`); the dictionary build repairs that typo before rewriting conditions.

The system `hunspell` binary (1.7.5) on the formal text: 45 words flagged with the source dictionary, 1 (কিনে) with an earlier built dictionary. This eval flagged none.

The built column's heap figure is the V8 heap after a garbage collection. The word list lives in WebAssembly memory, so that delta rounds to 0. The WebAssembly module is 622,080 bytes, 207,600 bytes gzipped, before `wasm-opt` (binaryen was not installed). spellbook's n-gram pass walks a hash table; the checker builds it with a fixed seed, so suggestion order no longer changes between processes. `bnspell eval` on the same dictionary scored the first suggestion at 67.4% (strict 69.6%) and the top 5 at 73.6% (strict 75.7%). Native suggest was 32.4 ms median and 80.4 ms p95 in default mode, and 31.4 ms median and 80.7 ms p95 in strict mode. Dictionary load was 0.058 s, and RSS grew by 17,268,736 bytes (high-water mark 25,325,568).

Strict mode caught 13 misspellings the default policy accepts, so misspelling-caught rises from 85.9% to 88.0%. The listed correction মহামারী is a variant, so the share of listed corrections accepted falls from 92.7% to 92.5%.

Known weaknesses: 14.1% of the misspellings are accepted by default (affix overgeneration, or the misspelling is itself a dictionary entry). Strict mode still accepts 12.0%. A restored hasant or an Avro/Bijoy key slip outranks a frequent unrelated edit, but two repairs in the same tier are still ordered by Wikipedia frequency. The runtime engine does not expand every affixed form at load time.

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
