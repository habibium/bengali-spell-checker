# Benchmarks

## Accuracy and speed

Run with `pnpm eval` from the repo root (`pnpm eval --verbose` from `packages/bengali-spell-checker` also lists the failing words). It builds the dictionary, then compares:

- **Source dictionary, raw input**: `dictionaries/bn_BD.Jacob-Thomas…` loaded into nspell as-is, the way the web demo worked before normalization.
- **Built dictionary, normalized input**: the output of `build:dictionary`, queried through `createSpellChecker`.

Test data:

- `packages/bengali-spell-checker/complex-words.txt`: 626 unique single-word `misspelling - correction` pairs. Some "corrections" are themselves wrong or disputed (for example শুন্য, শিক্ষাঙ্গণ, ধ্স, কাঙ্খিত, মহামারী, তফাৎ), so the "correct spelling accepted" ceiling is below 100%. Source and license of this file are not yet confirmed.
- `packages/bengali-spell-checker/eval/data/correct-text.txt`: 40 hand-written sentences of correctly spelled modern Bengali; every flagged word is a false positive.

Suggestions are compared after normalization, so the raw dictionary is not penalized for suggesting precomposed ড় ঢ় য়.

Results from 2026-11-29 (nspell 2.1.5, Node 24.20, Linux):

| Metric | Source dictionary, raw input | Built dictionary, normalized input |
|---|---|---|
| Correct spelling accepted (626 pairs) | 81.5% | 91.9% |
| Misspelling caught | 88.7% | 87.5% |
| Right fix is the first suggestion | 57.5% | 60.7% |
| Right fix in the top 5 | 63.9% | 66.1% |
| False positives in correct text (294 words) | 17.0% (50) | 0.3% (1) |
| Dictionary load | 4.9 s | 4.5 s |
| Heap after load | 379 MB | 409 MB |
| Check, per word | 0.1 µs | 0.3 µs |
| Suggest, median / p95 | 3 / 410 ms | 2 / 294 ms |

The system `hunspell` binary (1.7.5) on the same correct text: 45 words flagged with the source dictionary, 1 (কিনে) with the built one.

Known weaknesses: about 12% of misspellings are accepted (affix overgeneration, or the misspelling is itself a dictionary entry), suggestion ranking ignores word frequency, and nspell expands every affixed form at load time, which costs seconds and hundreds of MB.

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
