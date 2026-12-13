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
- `packages/bengali-spell-checker/eval/data/science-text.txt`: 645 lines (10,603 words) from 69 Bengali Wikipedia articles in physics, chemistry, biology, mathematics, geography and ICT, up to ten per article. Misspellings and non-Academy spellings in the source were changed to the Academy form, so every flagged word is a false positive. Every line was later compared with its source revision; `science-text-review.md` next to the file lists the fixes and 10 spellings left for a native speaker. Science words were added to the dictionary only from other articles; these 69 were held out.

Suggestions are compared after normalization, so the raw dictionary is not penalized for suggesting precomposed ড় ঢ় য়. When the listed correction is itself a variant in `data/variants.txt` (five Wikipedia pairs, such as সঙ্গিত → সঙ্গীত), its Academy form also counts as the right fix, because suggestions offer the Academy form.

Results from 2026-12-13 (nspell 2.1.5 for the source column, Rust core via WebAssembly for the built columns, Node 26.15.0, Linux). This `build:dictionary` run wrote 102,052 entries.

| Metric | Source dictionary, raw input | Built dictionary, Rust engine | Built dictionary, strict |
|---|---|---|---|
| Correct spelling accepted (604 pairs) | 85.8% | 100.0% | 100.0% |
| Misspelling caught | 91.1% | 90.1% | 97.2% |
| Right fix is the first suggestion | 60.8% | 75.3% | 82.1% |
| Right fix in the top 5 | 67.4% | 83.1% | 90.4% |
| False positives on formal text (294 words) | 17.0% (50) | 0.0% (0) | 0.0% (0) |
| False positives on informal text (127 words) | 18.9% (24) | 0.0% (0) | 0.0% (0) |
| False positives on science text (10603 words) | 22.5% (2387) | 4.6% (491) | 4.7% (500) |
| Dictionary load | 3.2 s | 0.1 s | — |
| Heap after load | 379 MB | 0 MB | — |
| Check, per word | 0.1 µs | 2.4 µs | 3.6 µs |
| Suggest, median / p95 | 2 / 233 ms | 35 / 120 ms | 32 / 119 ms |

Real typos (Wikipedia), 415 pairs. Both columns are the built dictionary. Default is the usual policy; strict flags variants.

| Metric | Default | Strict |
|---|---|---|
| Misspelling caught | 75.9% | 90.6% |
| Right fix is the first suggestion | 70.6% | 84.6% |
| Right fix in the top 5 | 72.8% | 87.5% |
| Right fix is the first suggestion, among caught | 93.0% | 93.4% |
| Right fix in the top 5, among caught | 95.9% | 96.5% |
| Suggest, median / p95 | 41 / 149 ms | 39 / 143 ms |

Ten future-tense conditions in the source affix file are missing an opening bracket (`^য়া]া` instead of `[^য়া]া`); the dictionary build repairs that typo before rewriting conditions.

The system `hunspell` binary (1.7.5) on the formal text: 45 words flagged with the source dictionary, 1 (কিনে) with an earlier built dictionary. This eval flagged none.

The built column's heap figure is the V8 heap after a garbage collection. The word list lives in WebAssembly memory, so that delta rounds to 0. The WebAssembly module is 643,693 bytes, 214,821 bytes gzipped, before `wasm-opt` (binaryen was not installed). spellbook's n-gram pass walks a hash table; the checker builds it with a fixed seed, so suggestion order no longer changes between processes. `bnspell eval` on the same dictionary scored the first suggestion at 75.3% (strict 82.1%) and the top 5 at 83.1% (strict 90.4%). Native suggest was 32.4 ms median and 89.1 ms p95 in default mode, and 29.1 ms median and 84.5 ms p95 in strict mode. Dictionary load was 0.112 s, and RSS grew by 18,653,184 bytes (high-water mark 28,626,944). On the 415 Wikipedia pairs, `bnspell eval` scored the first suggestion at 70.6% (strict 84.6%) and the top 5 at 72.8% (strict 87.5%). Native suggest there was 36.3 ms median and 103.4 ms p95 in default mode, and 34.9 ms median and 105.9 ms p95 in strict mode.

Strict mode caught 43 misspellings the default policy accepts, so misspelling-caught rises from 90.1% to 97.2%. Every listed correction in `complex-words.txt` is accepted in both modes.

Known weaknesses: 9.9% of the `complex-words.txt` misspellings are accepted by default (affix overgeneration, or the misspelling is itself a dictionary entry). Strict mode still accepts 2.8%. On the Wikipedia pairs, default mode accepts 24.1% and strict mode 9.4%. In the training half, the largest group of those accepted misspellings is an ী/ি swap. A restored hasant, a রেফ, a doubled consonant, or an Avro/Bijoy key slip outranks a frequent unrelated edit, but two repairs in the same tier are still ordered by Wikipedia frequency. The runtime engine does not expand every affixed form at load time.

On the science text, the built dictionary flagged 6.3% of words (667) before the science additions and 4.8% (512) after; strict mode went from 6.9% (733) to 5.5% (578). Those figures are from before the spelling review of the text; on the reviewed text the same dictionary flags 4.6% (491), and strict mode 4.7% (500). Strict mode dropped more because the review replaced variant spellings, which it rightly flags, with their Academy forms. What is still flagged is mostly terms that appear only in those held-out articles, such as কাইনেজ, নিউক্লাইড and ইউক্যারিওটিক.

## Hunspell export

`pnpm export:dictionary` writes the Hunspell files. Hunspell cannot rank suggestions by frequency: it lists REP replacements in table order, then MAP, KEY and TRY edits, and uses n-grams only when nothing else matched. The export therefore orders REP: the engine's one-letter confusion swaps first, then the repairs in `data/hunspell-rep.tsv`, chosen from Bengali Wikipedia misspellings, then the source dictionary's REP entries that help more than they hurt on those misspellings. KEY lists the engine's keyboard slips. Scored with libhunspell 1.7.6 on the same pairs as the engine, 10 suggestions each, inputs normalized:

| Metric | Engine | Hunspell export before | Hunspell export now |
|---|---|---|---|
| Right fix is the first suggestion (604 pairs) | 75.3% | 70.2% | 74.2% |
| Right fix in the top 5 (604 pairs) | 83.1% | 76.0% | 78.0% |
| Right fix is the first suggestion (415 Wikipedia pairs) | 70.6% | 63.6% | 67.5% |
| Right fix in the top 5 (415 Wikipedia pairs) | 72.8% | 68.7% | 71.1% |

Misspelling caught is 90.1% and 75.9% for all three. Hunspell accepts 7,625,848 of the 7,625,877 forms the engine accepts (99.9996%), and on 39,994 random Bengali Wikipedia tokens the two disagree on 8 (6 before). MAXNGRAMSUGS 0 or 2, MAXDIFF 3 or 7, ONLYMAXDIFF, and TRY ordered by error frequency were tried and gave no gain or a loss. The order of `bn_BD.dic` made no difference: Hunspell does not rerank edit suggestions, and the dictionary order only breaks ties between n-gram candidates in the same hash bucket. The suggestion code in the Hunspell 1.7.2 source works the same way; the scores above were measured with 1.7.6 only.

## Engine comparison

The bnspell columns below come from that run, before suggestions started offering the Academy form of a variant; the tables above are current.

Measured on 2026-12-05 with `packages/bengali-spell-checker/eval/compare/run.ts` (Node 24.23.0, Linux). Every input word is passed through `normalize` first. Suggestions are passed through the same function before they are compared with the correction, and each checker is asked for 10 suggestions. A fix is counted across all pairs, including misspellings the checker accepted. Suggestion time is the checker's own call, after one discarded warmup, and only for the misspellings that checker flagged. The table rounds that time to the nearest millisecond. The complex-word list was used while this dictionary was built, so it favours bnspell. The Wikipedia list is the fairer comparison. Two of the 415 Wikipedia pairs are identical after normalization.

bnspell is the built dictionary through the WebAssembly build of the Rust core, the same engine as the built columns above. Strict mode is that checker with variants flagged. The other columns are other products, not other modes of this one.

| Metric | bnspell | bnspell strict | Hunspell, Jacob 2022 | Hunspell, LibreOffice | Hunspell, Ankur | Aspell bn | BNLP | bhashabid | cspell bn |
|---|---|---|---|---|---|---|---|---|---|
| Correct spelling accepted (604 pairs) | 100.0% | 100.0% | 85.8% | 93.5% | 88.2% | 85.3% | 2.8% | 97.0% | 98.3% |
| Misspelling caught | 90.1% | 97.2% | 90.2% | 89.9% | 58.9% | 87.6% | 100.0% | 85.9% | 44.7% |
| Right fix is the first suggestion | 74.5% | 82.1% | 60.9% | 66.1% | 24.3% | 40.9% | 2.6% | 57.8% | 21.7% |
| Right fix in the top 5 | 82.9% | 90.4% | 67.5% | 72.5% | 36.4% | 64.4% | 2.8% | 63.2% | 34.8% |
| Right fix is the first suggestion, among caught | 82.7% | 84.5% | 67.5% | 73.5% | 41.3% | 46.7% | 2.6% | 67.2% | 48.5% |
| Right fix in the top 5, among caught | 92.1% | 93.0% | 74.9% | 80.7% | 61.8% | 73.5% | 2.8% | 73.6% | 77.8% |
| False positives on formal text (294 words) | 0.0% (0) | 0.0% (0) | 15.3% (45) | 3.1% (9) | 4.4% (13) | 29.3% (86) | 63.6% (187) | 10.5% (31) | 0.3% (1) |
| False positives on informal text (127 words) | 0.0% (0) | 0.0% (0) | 14.2% (18) | 7.9% (10) | 6.3% (8) | 32.3% (41) | 48.0% (61) | 18.1% (23) | 3.9% (5) |
| Suggest samples | 544 | 587 | 545 | 543 | 356 | 529 | 604 | 519 | 270 |
| Suggest, median / p95 | 36 / 129 ms | 35 / 134 ms | 1 / 73 ms | 1 / 81 ms | 113 / 175 ms | 0 / 1 ms | 0 / 0 ms | 1 / 4 ms | 4 / 6 ms |

Real typos (Wikipedia), 415 pairs.

| Metric | bnspell | bnspell strict | Hunspell, Jacob 2022 | Hunspell, LibreOffice | Hunspell, Ankur | Aspell bn | BNLP | bhashabid | cspell bn |
|---|---|---|---|---|---|---|---|---|---|
| Correct spelling accepted (415 pairs) | 100.0% | 98.8% | 88.0% | 94.5% | 91.8% | 57.8% | 7.5% | 92.3% | 96.4% |
| Misspelling caught | 75.9% | 90.6% | 88.9% | 88.7% | 53.5% | 88.0% | 99.0% | 81.9% | 37.6% |
| Right fix is the first suggestion | 70.4% | 84.1% | 65.8% | 69.9% | 27.5% | 29.4% | 6.0% | 45.1% | 21.2% |
| Right fix in the top 5 | 72.8% | 86.7% | 71.6% | 76.9% | 41.7% | 42.7% | 6.7% | 48.0% | 31.3% |
| Right fix is the first suggestion, among caught | 92.7% | 92.8% | 74.0% | 78.8% | 51.4% | 33.4% | 6.1% | 55.0% | 56.4% |
| Right fix in the top 5, among caught | 95.9% | 95.7% | 80.5% | 86.7% | 77.9% | 48.5% | 6.8% | 58.5% | 83.3% |
| Suggest samples | 315 | 376 | 369 | 368 | 222 | 365 | 411 | 340 | 156 |
| Suggest, median / p95 | 43 / 149 ms | 53 / 173 ms | 1 / 93 ms | 1 / 91 ms | 129 / 186 ms | 0 / 1 ms | 0 / 0 ms | 1 / 4 ms | 3 / 6 ms |

Versions:

- bnspell: dictionary built that day, 100,907 entries, WebAssembly core. Strict is the same checker with strict mode on.
- Hunspell 1.7.5, the system libhunspell, with Jacob Thomas bn_BD 0.01 (2022-08-02, GPL-2.0-or-later, 87,639 dictionary lines). The Firefox add-on BCM Bengali (Bangladesh) Spellchecker 1.0.1 is those same aff and dic bytes. The add-on listing says GPL-2.0-only.
- Hunspell 1.7.5 with LibreOffice/dictionaries commit `6f1303d9eb03d1d6e0f8dcbfa9c007e651a932ea` (2025-10-23, GPL-2.0-or-later). The dic file hashes to the same value as the 2022 dictionary. The aff file adds an `ICONV` from decomposed য় to precomposed য়. LibreOffice uses this dictionary for bn_BD and bn_IN. The separate bn_IN files were removed in commit `1d83225` (2025-05-10) because they were copies of bn_BD.
- Hunspell 1.7.5 with the Ankur Firefox add-on Bengali (Bangladesh) Dictionary 0.9b.2resigned1. The dictionary readme inside it says version 0.09b, 2016-04-18, 503,573 entries, and no affix rules. It is based on the Aspell list by Dr. Abhijit Das and Taneem Ahmed, extended by the Ankur group. GPL-2.0-or-later in the add-on's Copyright file.
- GNU Aspell 0.60.8.3 (LGPL-2.1) and aspell6-bn 0.01.1-1 (2004-08-24, GPL-2.0-or-later). `aspell dump master` lists 110,752 words. This is the original Ankur/Bengali Linux list. Aspell was built from the pinned tarball into the harness cache.
- BNLP `bnlp-toolkit` 4.4.1 (MIT), `BengaliSpellChecker` on symspellpy 6.10.2 (MIT). The loaded default dictionary has 791 entries.
- bhashabid 1.0.1 (MIT), published 2026-11-15. The loaded lexicon has 78,625 entries. Of the 78,737 lines in the packaged list, 78,584 are stems from the Jacob bn_BD dictionary with the affix flags removed. Its `is_known` also accepts a stem plus a suffix or a split compound, and suggestions only consider words whose length differs by at most one.
- cspell 10.7.0 (MIT) with `@cspell/dict-bn` 1.0.6 (GPL-3.0-only), a trie of `BengaliWordList_439.txt` from MinhasKamal/BengaliDictionary. The default English configuration was turned off. Ten suggestions were requested, without extra tie results.

On the Wikipedia pairs, default bnspell catches fewer misspellings than Hunspell with either bn_BD affix file and fewer than Aspell: 75.9% against 88.9%, 88.7%, and 88.0%. LibreOffice also places the right word in the top 5 more often there, 76.9% against 72.8%. Strict mode catches 90.6% and puts the right word first 84.1% of the time, and it still marks none of the formal or informal sample. It rejects 5 of the 415 Wikipedia corrections.

Suggestion speed goes the other way. Hunspell's median on the Jacob and LibreOffice dictionaries is about 1 ms, Aspell's median is 0.4 ms, bhashabid's is about 1 ms, and cspell's is about 4 ms. BNLP's median is 0.01 ms. The WebAssembly checker takes 36 ms median on the complex-word misses and 43 ms on the Wikipedia misses. Ankur is the slow column, 113 ms and 129 ms median, because suggestions walk a flat list of half a million words. Hunspell's 95th percentile on the Jacob dictionary is 73 ms on the complex-word misses and 93 ms on the Wikipedia misses, still under this checker's median.

The Jacob 2022 affix file and the LibreOffice affix file are not the same test. Same dic, different aff. LibreOffice accepts more of the listed corrections (93.5% and 94.5% against 85.8% and 88.0%) and flags fewer words in the formal sample (9 against 45). The 45 formal flags match an earlier run of the `hunspell` 1.7.5 binary on that dictionary. The usual policy here still flags none of those words, and its first suggestion is right more often on the complex-word list (74.5% against 66.1%).

Ankur's list contains many of the spellings this eval counts as wrong, including দক্ষিন and ক্ষতিগ্রস্থ, so it catches 58.9% and 53.5% of the misspellings. Aspell's 2004 list accepts 57.8% of the Wikipedia corrections and puts the right word first for 29.4% of those pairs. BNLP's 791-word list rejects almost every real word and almost never suggests the listed correction. bhashabid accepts 97.0% of the complex-word corrections and 92.3% of the Wikipedia corrections, with 31 formal false positives, and its first suggestion is the listed correction 57.8% and 45.1% of the time. cspell marks 1 formal word and 5 informal words, and it catches 44.7% and 37.6% of the misspellings.

Google Docs and Microsoft Word were not called. `packages/bengali-spell-checker/eval/compare/manual-protocol.md` is the hand procedure: the first 50 Wikipedia pairs and `eval/data/correct-text.txt`. Avro Keyboard and OpenBangla suggest words from Latin phonetic keystrokes, so they were not scored on Bengali-script typos. Upstream pyspellchecker ships no Bengali word list.

Checksums, the download steps, and the command are in `packages/bengali-spell-checker/eval/compare/README.md`. Third-party files stay in that directory's gitignored cache.
