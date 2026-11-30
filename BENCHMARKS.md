# Benchmarks

## Accuracy and speed

Run with `pnpm eval` from the repo root (`pnpm eval --verbose` from `packages/bengali-spell-checker` also lists the failing words). It builds the dictionary, then compares:

- **Source dictionary, raw input**: `dictionaries/bn_BD.Jacob-Thomas…` loaded into nspell as-is, the way the web demo worked before normalization.
- **Built dictionary, normalized input**: the output of `build:dictionary`, queried through `createSpellChecker`.

Test data:

- `packages/bengali-spell-checker/complex-words.txt`: 626 unique single-word `misspelling - correction` pairs. Some "corrections" are themselves wrong or disputed (for example শুন্য, শিক্ষাঙ্গণ, ধ্স, কাঙ্খিত, মহামারী, তফাৎ), so the "correct spelling accepted" ceiling is below 100%. Source and license of this file are not yet confirmed.
- `packages/bengali-spell-checker/eval/data/correct-text.txt`: 40 hand-written sentences of correctly spelled modern Bengali; every flagged word is a false positive.
- `packages/bengali-spell-checker/eval/data/informal-text.txt`: one social-media post in informal Bangladeshi spelling, with colloquial futures and loanwords kept; every flagged word is a false positive.

Suggestions are compared after normalization, so the raw dictionary is not penalized for suggesting precomposed ড় ঢ় য়.

Results from 2026-11-30 (nspell 2.1.5, Node 24.20, Linux):

| Metric | Source dictionary, raw input | Built dictionary, normalized input |
|---|---|---|
| Correct spelling accepted (626 pairs) | 81.5% | 91.9% |
| Misspelling caught | 88.7% | 87.5% |
| Right fix is the first suggestion | 57.5% | 60.7% |
| Right fix in the top 5 | 63.9% | 66.1% |
| False positives on formal text (294 words) | 17.0% (50) | 0.3% (1) |
| False positives on informal text (127 words) | 18.9% (24) | 0.0% (0) |
| Dictionary load | 3.6 s | 7.7 s |
| Heap after load | 379 MB | 432 MB |
| Check, per word | 0.3 µs | 0.2 µs |
| Suggest, median / p95 | 3 / 394 ms | 2 / 313 ms |

Ten future-tense conditions in the source affix file are missing an opening bracket (`^য়া]া` instead of `[^য়া]া`); the dictionary build repairs that typo before rewriting conditions.

The system `hunspell` binary (1.7.5) on the formal text: 45 words flagged with the source dictionary, 1 (কিনে) with the built one.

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
