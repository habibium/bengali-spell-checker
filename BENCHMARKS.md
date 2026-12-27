# Benchmarks

## Accuracy and speed

Run with `pnpm eval` from the repo root (`pnpm eval --verbose` from `packages/bengali-spell-checker` also lists the failing words). It builds the dictionary, then compares:

- **Source dictionary, raw input**: `dictionaries/bn_BD.Jacob-Thomas…` loaded into nspell as-is, the way the web demo worked before normalization.
- **Built dictionary, Rust engine**: the output of `build:dictionary`, queried through `createSpellChecker`. That function runs the Rust core (spellbook) compiled to WebAssembly. This is non-strict mode: Bangla Academy spellings and the widely used variants in `data/variants.txt`.
- **Built dictionary, strict**: the same checker with strict mode on. A variant, including a variant plus a suffix, is flagged, and the first suggestion is the Academy form.

Strict mode is the default in every tool from 0.4.0. The eval passes the mode explicitly, so the non-strict columns still measure the variant-accepting policy.

`bnspell eval` prints the non-strict and strict scores for that built dictionary.

Test data:

- `packages/bengali-spell-checker/complex-words.txt`: 604 unique single-word `misspelling - correction` pairs. The pairs were AI-generated, not collected from real writing; wrong or reversed answers were corrected by hand. Some dictionary fixes were found through this list, so the Wikipedia pairs below are the fairer measure.
- `packages/bengali-spell-checker/eval/data/wiki-typos.tsv`: 410 real misspelling/correction pairs from Bengali Wikipedia spelling fixes. Each pair counts once. The revision count in the file is not a weight. "Among caught" uses only the misspellings the checker flagged. The file is the held-out half of a larger mined set whose other half is not in the repository, so `eval/run.ts` splits it again: a pair is in the training half (212 pairs) when the first byte of the SHA-256 of `misspelling<TAB>correction` is even, and in the held-out half (198 pairs) otherwise. Dictionary fixes are chosen from the training half only. Five pairs that changed খ্রিষ্ট to খ্রিস্ট or the reverse were removed for every checker on 2026-12-26, because Wikipedia editors and the Academy disagree on that spelling; older results below still count 415.
- `packages/bengali-spell-checker/eval/data/correct-text.txt`: 40 sentences of correctly spelled modern Bengali, reviewed by a native speaker; every flagged word is a false positive.
- `packages/bengali-spell-checker/eval/data/informal-text.txt`: one social-media post in informal Bangladeshi spelling, with colloquial futures and loanwords kept; every flagged word is a false positive.
- `packages/bengali-spell-checker/eval/data/science-text.txt`: 645 lines (10,603 words) from 69 Bengali Wikipedia articles in physics, chemistry, biology, mathematics, geography and ICT, up to ten per article. Misspellings and non-Academy spellings in the source were changed to the Academy form, so every flagged word is a false positive. Every line was later compared with its source revision; `science-text-review.md` next to the file lists the fixes and 10 spellings left for a native speaker. Science words were added to the dictionary only from other articles; these 69 were held out.

Suggestions are compared after normalization, so the raw dictionary is not penalized for suggesting precomposed ড় ঢ় য়. When the listed correction is itself a variant in `data/variants.txt` (five Wikipedia pairs, such as সঙ্গিত → সঙ্গীত), its Academy form also counts as the right fix, because suggestions offer the Academy form.

Results from 2026-12-27, with speed and load from 2026-12-26 (nspell 2.1.5 for the source column, Rust core via WebAssembly for the built columns, Node 26.15.1, Linux). This `build:dictionary` run wrote 102,055 entries.

| Metric | Source dictionary, raw input | Built dictionary, Rust engine | Built dictionary, strict |
|---|---|---|---|
| Correct spelling accepted (604 pairs) | 85.8% | 100.0% | 100.0% |
| Misspelling caught | 91.1% | 91.1% | 98.2% |
| Right fix is the first suggestion | 60.8% | 82.5% | 89.4% |
| Right fix in the top 5 | 67.4% | 87.1% | 94.2% |
| False positives on formal text (294 words) | 17.0% (50) | 0.0% (0) | 0.0% (0) |
| False positives on informal text (127 words) | 18.9% (24) | 0.0% (0) | 0.0% (0) |
| False positives on science text (10603 words) | 22.5% (2384) | 4.6% (490) | 4.7% (498) |
| Dictionary load | 4.7 s | 0.2 s | — |
| Heap after load | 379 MB | 0 MB | — |
| Check, per word | 0.1 µs | 2.7 µs | 4.1 µs |
| Suggest, median / p95 | 2 / 281 ms | 39 / 145 ms | 39 / 146 ms |

Real typos (Wikipedia), 410 pairs. Both columns are the built dictionary. Non-strict accepts variants; strict, the default, flags them.

| Metric | Non-strict | Strict |
|---|---|---|
| Misspelling caught | 78.3% | 93.4% |
| Right fix is the first suggestion | 74.4% | 89.3% |
| Right fix in the top 5 | 76.8% | 92.0% |
| Right fix is the first suggestion, among caught | 95.0% | 95.6% |
| Right fix in the top 5, among caught | 98.1% | 98.4% |
| Suggest, median / p95 | 52 / 169 ms | 44 / 154 ms |

The same pairs by half:

| Metric | Training, non-strict | Training, strict | Held-out, non-strict | Held-out, strict |
|---|---|---|---|---|
| Misspelling caught | 79.7% | 94.3% | 76.8% | 92.4% |
| Right fix is the first suggestion | 76.9% | 91.5% | 71.7% | 86.9% |
| Right fix in the top 5 | 78.8% | 93.4% | 74.7% | 90.4% |

### Words spelled by ear (2026-12-27)

A reader typed বিসশবাসি for বিশ্বাসী and got বিসিসি. Suggestions now include words that sound like the query: হসন্ত and doubled consonants are ignored, look-alike letters (শ ষ স, ন ণ, ি ী, ক্ষ খ, জ্ঞ গ্গ, ৃ রি) count as one, and ব, ম and য ফলা may be missing. A match that also needs aspirated letters folded (দ for ধ) or ো ignored (বিশশোবাসি for বিশ্ববাসী) ranks lower. The scan covers the 99,978 words with a known frequency and added no measurable time when both builds ran back to back. The first suggestion is right for 89.4% of the complex-word pairs in strict mode, up from 83.4%, and for 89.3% of the Wikipedia pairs, up from 87.6%.

Two held-out pairs (শশুর, সম্মননা) were seen while the rules were refined. Both were already right before this change, but the held-out half is no longer strictly unseen for suggestions, so "Typos nobody tuned for" below and the website keep the scores measured before it.

### খ্রিষ্ট is the standard spelling (2026-12-26)

Standard Bangladeshi usage, including the Academy's dictionaries, keeps ষ্ট in খ্রিষ্ট, খ্রিষ্টাব্দ, খ্রিষ্টান, খ্রিষ্টীয় and খ্রিষ্টপূর্ব, an exception to the rule that foreign words take স. The dictionary had it the other way round, so strict mode flagged the right form. The খ্রিস্ট forms are now the variants.

### এ for ত্র, and everyday words (2026-12-26)

এ typed for the look-alike ত্র is now repaired: পাএি used to suggest পাখি, and ছাএী suggested ছাগী. A fix that only drops a রেফ ranks below other one-letter fixes, so মুর্খ gives মূর্খ before মুখ. আসকে, a kind of pitha but far more often a misspelling, is a variant of আজকে in strict mode. The hundreds from দুইশ to নয়শো, বায়োডাটা and মাশাআল্লাহ are accepted. The first suggestion is right for 83.4% of the complex-word pairs in strict mode, up from 83.3%; no other figure changed.

### Impossible spellings (2026-12-26)

23 entries of the source dictionary have two vowel signs on one letter (গোা, সিরাজদেৌল্লাহ), and suffix rules built more of them, such as the suggestion ভিেস. The engine now rejects every such word, which removes about 3,000 of the 7.6 million accepted forms. No accuracy figure changed.

On 2026-12-27 about 60 everyday words the dictionary wrongly flagged were added, among them চায়ের, ভাইয়েরা, উনার and একষট্টি. They came from hand-written lists of household, family and chat words and from frequent Bengali Wikipedia words, not from the test texts. No accuracy figure changed.

### Common misspellings and new words (2026-12-26)

A hand-written list of 230 well-known misspellings turned up entries the source dictionary or the Wikidata names accepted: উজ্জল, দুষিত, দূর্গা, আকাঙ্খা, দীর্ঘজীবি, বাল্মিকী, শান্তনা and নারি are removed, and রানী, রাণী, দাদী, উল্লেখিত and কীবোর্ড are variants. Ten everyday loanwords (ব্লুটুথ, স্যানিটাইজার, পাওয়ারব্যাংক, ...) and the name সেন্টমার্টিন are added. None of them was taken from the test files or from the Wiktionary lists below.

### Fewer accepted misspellings (2026-12-13)

Before is commit `af25a7f`, scored with the same `eval/run.ts`. Each cell is misspellings caught, then the right fix as the first suggestion; the false-positive rows give the share of words flagged.

| Set | Before, non-strict | After, non-strict | Before, strict | After, strict |
|---|---|---|---|---|
| Wikipedia training half (214 pairs) | 75.7%, 72.0% | 79.0%, 74.8% | 90.2%, 85.5% | 94.4%, 89.7% |
| Wikipedia held-out half (201 pairs) | 76.1%, 69.2% | 76.6%, 69.7% | 91.0%, 83.6% | 91.5%, 84.1% |
| `complex-words.txt` (604 pairs) | 90.1%, 75.3% | 91.1%, 76.3% | 97.2%, 82.1% | 98.2%, 83.1% |
| False positives, formal text | 0.0% (0) | 0.0% (0) | 0.0% (0) | 0.0% (0) |
| False positives, informal text | 0.0% (0) | 0.0% (0) | 0.0% (0) | 0.0% (0) |
| False positives, science text | 4.6% (491) | 4.6% (491) | 4.7% (500) | 4.7% (499) |

The causes fixed, from the misspellings the training half accepted:

- The source's bare ী suffix (flag দ) was on 2,148 stems, including loanwords and tadbhava words where the Academy writes ি. The build now drops it from a stem when `word-frequency.tsv` counts stem+ি more often than stem+ী: 344 stems, and 306 forms such as জাপানী, পার্টী, মাটী and উসমানী are no longer accepted.
- 13 source stems double a consonant after রেফ, which the Academy rules drop: পর্য্যন্ত, আর্য্য, মাধুর্য্য and অর্ব্বুদ are removed; nine surnames, dynasty and place names (চক্রবর্ত্তী, মৌর্য্য, ...) are now variants, so strict mode flags them.
- Junk source stems whose confusable form is 9 to 600 times more frequent: বিষদ, অন্তঃসত্তা, বন্দোপাধ্যায়, কম্পানি, ঘুসখোর, প্রমূখ, and গনা and গনানো, whose verb class built গনিত and গন.
- The source gives আরো the human-noun class, which built আরোও and আরোরা. A `word/stem` removal of a word another list adds now resets it to that list's flags.
- Wikidata name tokens that are misspellings of common words or places (স্তান, আফগানিস্থান, তাইল্যান্ড, কর্ণেল, শিক্ষন, সমর্পন, নর্ত) are removed, and nine loanword spellings among them (রপ্তানী, সুন্নী, সুফী, ক্রীম, ব্যাঙ্কিং, ...) are now variants.
- Missing variant pairs: খ্রিষ্ট (and with it খ্রিষ্টান, খ্রিষ্টপূর্ব, খ্রিষ্টীয়), উদঘাটন, ঘুস, ফিলিস্তিনী.
- Strict mode read দেয়াল, দেয়ালে and দেয়ালের as the variant দেয়া plus a suffix. A `word<TAB>word` line in `variants.txt` now marks a standard word that begins with a variant, and a name form (এলিসন, পিঙ্কি) is never split either.
- Two source entries ended in an unassigned danda code point (অনুবাদক৤, সূচনায়৤) and one in । (সাভার।); the build strips it. The ten entries with ’ (কা’বা, তা’আলা, দু’হাতে, ...) are dropped: the tokenizer splits at ’, so they could never match, and suggesting বিদ’আত produced two flagged halves. কাবা, তাআলা and দুহাতে were already accepted; বিদআত is added.

Right fix first among caught dropped from 93.0% to 92.9% in non-strict mode because one newly caught word, আরোও, gets আলোও first and আরও second.

Ten future-tense conditions in the source affix file are missing an opening bracket (`^য়া]া` instead of `[^য়া]া`); the dictionary build repairs that typo before rewriting conditions.

The system `hunspell` binary (1.7.5) on the formal text: 45 words flagged with the source dictionary, 1 (কিনে) with an earlier built dictionary. This eval flagged none.

The built column's heap figure is the V8 heap after a garbage collection. The word list lives in WebAssembly memory, so that delta rounds to 0. The WebAssembly module is 652,678 bytes, 217,712 bytes gzipped, before `wasm-opt` (binaryen was not installed). spellbook's n-gram pass walks a hash table; the checker builds it with a fixed seed, so suggestion order no longer changes between processes. `bnspell eval` on the same dictionary scored the first suggestion at 76.3% (strict 83.1%) and the top 5 at 84.1% (strict 91.4%). Native suggest was 34.0 ms median and 90.8 ms p95 in non-strict mode, and 30.9 ms median and 90.4 ms p95 in strict mode. Dictionary load was 0.118 s, and RSS grew by 18,661,376 bytes (high-water mark 28,569,600); the previous dictionary measured 0.118 to 0.122 s and 18,788,352 bytes on the same machine that day. The WebAssembly load in the table above reads 0.2 s; the previous dictionary read 0.2 to 0.3 s in the same session, so that row moved with machine load, not the dictionary. On the 415 Wikipedia pairs, `bnspell eval` scored the first suggestion at 72.3% (strict 87.0%) and the top 5 at 74.7% (strict 89.9%). Native suggest there was 37.8 ms median and 104.5 ms p95 in non-strict mode, and 37.4 ms median and 110.3 ms p95 in strict mode.

Strict mode caught 43 misspellings non-strict mode accepts, so misspelling-caught rises from 91.1% to 98.2%. Every listed correction in `complex-words.txt` is accepted in both modes.

Known weaknesses: on the Wikipedia pairs, non-strict mode still accepts 22.2% of misspellings and strict mode 7.0%. In the training half, 33 of the 45 misspellings non-strict mode accepts are listed variants, most of them ী for ি (শ্রেণী, ফরাসী, বাড়ীর); non-strict mode accepts those by design and strict mode flags them. The other 12, which strict mode accepts too, are real words or doubtful corrections: হত, যা, অনুগত, মতই, লক্ষে, দুর, পারেনি, ঘাটিতে (ঘা plus টিতে), the place name আদ্রা, বর্ন (also the name Born), and লোকসংগীতের and সংগীতে, where the listed correction is the non-Academy form. The held-out half gained one caught word in each mode, so most of the training-half gain came from fixing single entries rather than rules that carry over. 8.9% of the `complex-words.txt` misspellings are accepted in non-strict mode, nearly all listed variants; strict mode still accepts 1.8% (11 words): real words (ক্রুর, ব্যাপি), names (শংকর, উর্মি), spellings Wikipedia prefers over the listed correction (পশ্চাৎগামী, লঘুকরণ), and forms built from short or junk stems (গগণ from the letter গ, মনিষী, তর্জনি). A restored hasant, a রেফ, a doubled consonant, or an Avro/Bijoy key slip outranks a frequent unrelated edit, but two repairs in the same tier are still ordered by Wikipedia frequency. The runtime engine does not expand every affixed form at load time.

On the science text, the built dictionary flagged 6.3% of words (667) before the science additions and 4.8% (512) after; strict mode went from 6.9% (733) to 5.5% (578). Those figures are from before the spelling review of the text; on the reviewed text the same dictionary flags 4.6% (491), and strict mode 4.7% (500). Strict mode dropped more because the review replaced variant spellings, which it rightly flags, with their Academy forms. What is still flagged is mostly terms that appear only in those held-out articles, such as কাইনেজ, নিউক্লাইড and ইউক্যারিওটিক. Strict mode now flags 499: দেয়ালের is no longer read as a variant.

## Speed in a browser

Measured on 2026-12-26 in headless Chromium on an Intel Core i5-12400, with the website's own worker in strict mode. The text is the 10,000 most frequent words of `bn_BD.freq`, all different. Checking it took 57 to 71 ms over 18 runs, and 81 to 94 ms when three pages ran at once. Loading the dictionary took about 0.3 s, once. The "Time it on this device" button on the home page runs the same check, so slower devices will show a higher number.

Checking uses the dictionary and affix rules only. There is no AI model and no network request.

## Hunspell export

`pnpm export:dictionary` writes the Hunspell files. Hunspell cannot rank suggestions by frequency: it lists REP replacements in table order, then MAP, KEY and TRY edits, and uses n-grams only when nothing else matched. The export therefore orders REP: the engine's one-letter confusion swaps first, then the repairs in `data/hunspell-rep.tsv`, chosen from Bengali Wikipedia misspellings, then the source dictionary's REP entries that help more than they hurt on those misspellings. KEY lists the engine's keyboard slips. Scored with libhunspell 1.7.6 on the same pairs as the engine, 10 suggestions each, inputs normalized:

| Metric | Engine | Hunspell export before | Hunspell export now |
|---|---|---|---|
| Right fix is the first suggestion (604 pairs) | 76.3% | 70.2% | 75.3% |
| Right fix in the top 5 (604 pairs) | 84.1% | 76.0% | 79.0% |
| Right fix is the first suggestion (415 Wikipedia pairs) | 72.3% | 63.6% | 69.2% |
| Right fix in the top 5 (415 Wikipedia pairs) | 74.7% | 68.7% | 73.0% |

This table is from the 2026-12-13 dictionary fixes; before them they were 75.3%, 83.1%, 70.6% and 72.8% for the engine and 74.2%, 78.0%, 67.5% and 71.1% for the export, which the `hunspell` 1.7.6 binary in pipe mode reproduces. Misspelling caught is 91.1% and 77.8% for the engine and the export (90.1% and 75.9% before). The export expanded 7,623,429 accepted forms, 2,447 fewer than before; with the 2026-12-26 dictionary it expands 7,621,667. On the earlier dictionary, Hunspell accepted 7,625,848 of the 7,625,877 forms the engine accepts (99.9996%), and on 39,994 random Bengali Wikipedia tokens the two disagreed on 8 (6 before). MAXNGRAMSUGS 0 or 2, MAXDIFF 3 or 7, ONLYMAXDIFF, and TRY ordered by error frequency were tried and gave no gain or a loss. The order of `bn_BD.dic` made no difference: Hunspell does not rerank edit suggestions, and the dictionary order only breaks ties between n-gram candidates in the same hash bucket. The suggestion code in the Hunspell 1.7.2 source works the same way; the scores above were measured with 1.7.6 only.

## Engine comparison

Measured on 2026-12-26 with `packages/bengali-spell-checker/eval/compare/run.ts` (Node 26.15.1, Linux); the bnspell suggestion scores under "All pairs" are from 2026-12-27. Every input word is passed through `normalize` first. Suggestions are passed through the same function before they are compared with the correction, and each checker is asked for 10 suggestions. A fix is counted across all pairs, including misspellings the checker accepted. Suggestion time is the checker's own call, after one discarded warmup, and only for the misspellings that checker flagged. The table rounds that time to the nearest millisecond.

bnspell is the built dictionary through the WebAssembly build of the Rust core, the same engine as the built columns above, so its scores here differ slightly only because it is asked for 10 suggestions instead of 5. Strict mode, the default, is that checker with variants flagged. The other columns are other products, not other modes of this one.

### Typos nobody tuned for

The fairest table: the held-out half of the Wikipedia typos, 198 pairs. Dictionary fixes are chosen from the other half only. The website quotes the strict column and the other checkers from here.

| Metric | bnspell | bnspell strict | Hunspell, Jacob 2022 | Hunspell, LibreOffice | Hunspell, Ankur | Aspell bn | BNLP | bhashabid | cspell bn |
|---|---|---|---|---|---|---|---|---|---|
| Misspelling caught | 76.8% | 92.4% | 90.4% | 89.9% | 50.5% | 89.9% | 99.5% | 83.8% | 35.4% |
| Right fix is the first suggestion | 69.7% | 85.4% | 63.6% | 68.2% | 26.8% | 30.3% | 6.6% | 48.5% | 18.7% |
| Right fix in the top 5 | 72.7% | 88.4% | 70.7% | 76.3% | 36.9% | 44.9% | 7.1% | 51.5% | 29.3% |

BNLP catches nearly everything because its 791-word list rejects nearly every word.

### Word forms

The distinct words each dictionary accepts after its affix rules are applied, counted by `eval/compare/forms.ts` (and by `pnpm export:dictionary` for ours, which uses the same expansion). Every form is passed through `normalize` before it is counted. The counts include regular forms few people write, such as a rare suffix on a rare noun, in every dictionary that has affix rules. Compounds that our engine accepts at run time are not counted.

| Dictionary | Word forms accepted |
|---|---|
| bnspell | 7,621,667 |
| Hunspell, Jacob 2022 (the Firefox add-on) | 3,740,716 |
| Hunspell, LibreOffice | 3,564,755 |
| Hunspell, Ankur | 490,279 |
| Aspell bn | 110,752 |

bhashabid adds suffixes and splits compounds while it checks, so it has no fixed count; its list has 78,625 entries. BNLP has 791.

### Names and English loanwords

Two lists nobody used to build this dictionary: the single-word titles in Wiktionary's categories [Bengali proper nouns](https://en.wiktionary.org/wiki/Category:Bengali_proper_nouns) and [Bengali terms borrowed from English](https://en.wiktionary.org/wiki/Category:Bengali_terms_borrowed_from_English), fetched on 2026-12-26. Both include older and non-Academy spellings (অগাষ্ট, আর্জেণ্টিনা), which strict mode rightly flags.

| Metric | bnspell | bnspell strict | Hunspell, Jacob 2022 | Hunspell, LibreOffice | Hunspell, Ankur | Aspell bn | BNLP | bhashabid | cspell bn |
|---|---|---|---|---|---|---|---|---|---|
| Proper nouns accepted (1234 words) | 88.7% | 87.9% | 67.7% | 77.8% | 77.0% | 31.4% | 1.1% | 81.1% | 89.5% |
| English loanwords accepted (519 words) | 87.7% | 86.7% | 69.2% | 78.2% | 80.9% | 31.6% | 1.5% | 79.6% | 89.2% |

cspell accepts slightly more of both lists, but its word list also accepts most misspellings: it catches 35.4% of the held-out typos.

### All pairs

The complex-word list was used while this dictionary was built, so it favours bnspell. Two of the 410 Wikipedia pairs are identical after normalization.

| Metric | bnspell | bnspell strict | Hunspell, Jacob 2022 | Hunspell, LibreOffice | Hunspell, Ankur | Aspell bn | BNLP | bhashabid | cspell bn |
|---|---|---|---|---|---|---|---|---|---|
| Correct spelling accepted (604 pairs) | 100.0% | 100.0% | 85.8% | 93.5% | 88.2% | 85.3% | 2.8% | 97.0% | 98.3% |
| Misspelling caught | 91.1% | 98.2% | 90.2% | 89.9% | 58.9% | 87.6% | 100.0% | 85.9% | 44.7% |
| Right fix is the first suggestion | 82.5% | 89.4% | 61.1% | 66.1% | 24.3% | 40.9% | 2.6% | 57.8% | 21.7% |
| Right fix in the top 5 | 87.1% | 94.2% | 66.6% | 72.8% | 36.1% | 64.4% | 2.8% | 63.2% | 34.8% |
| Right fix is the first suggestion, among caught | 90.5% | 91.1% | 67.7% | 73.5% | 41.3% | 46.7% | 2.6% | 67.2% | 48.5% |
| Right fix in the top 5, among caught | 95.6% | 96.0% | 73.8% | 81.0% | 61.2% | 73.5% | 2.8% | 73.6% | 77.8% |
| False positives on formal text (294 words) | 0.0% (0) | 0.0% (0) | 15.3% (45) | 3.1% (9) | 4.4% (13) | 29.3% (86) | 63.6% (187) | 10.5% (31) | 0.3% (1) |
| False positives on informal text (127 words) | 0.0% (0) | 0.0% (0) | 14.2% (18) | 7.9% (10) | 6.3% (8) | 32.3% (41) | 48.0% (61) | 18.1% (23) | 3.9% (5) |
| Suggest samples | 550 | 593 | 545 | 543 | 356 | 529 | 604 | 519 | 270 |
| Suggest, median / p95 | 36 / 127 ms | 35 / 141 ms | 1 / 126 ms | 0 / 66 ms | 161 / 276 ms | 0 / 1 ms | 0 / 0 ms | 1 / 4 ms | 4 / 7 ms |

Real typos (Wikipedia), 410 pairs.

| Metric | bnspell | bnspell strict | Hunspell, Jacob 2022 | Hunspell, LibreOffice | Hunspell, Ankur | Aspell bn | BNLP | bhashabid | cspell bn |
|---|---|---|---|---|---|---|---|---|---|
| Correct spelling accepted (410 pairs) | 100.0% | 99.0% | 88.0% | 94.6% | 91.7% | 58.5% | 7.6% | 92.7% | 96.3% |
| Misspelling caught | 78.3% | 93.4% | 89.3% | 89.0% | 53.9% | 87.8% | 99.0% | 82.2% | 37.8% |
| Right fix is the first suggestion | 73.9% | 89.0% | 65.9% | 70.0% | 27.8% | 29.8% | 6.1% | 46.1% | 21.2% |
| Right fix in the top 5 | 76.3% | 91.5% | 71.7% | 77.1% | 42.2% | 43.2% | 6.8% | 48.3% | 31.5% |
| Right fix is the first suggestion, among caught | 94.4% | 95.3% | 73.8% | 78.6% | 51.6% | 33.9% | 6.2% | 56.1% | 56.1% |
| Right fix in the top 5, among caught | 97.5% | 97.9% | 80.3% | 86.6% | 78.3% | 49.2% | 6.9% | 58.8% | 83.2% |
| Suggest samples | 321 | 383 | 366 | 365 | 221 | 360 | 406 | 337 | 155 |
| Suggest, median / p95 | 43 / 152 ms | 60 / 237 ms | 1 / 96 ms | 0 / 80 ms | 133 / 194 ms | 0 / 1 ms | 0 / 0 ms | 1 / 4 ms | 3 / 5 ms |

Versions:

- bnspell: dictionary built that day, 102,054 entries, WebAssembly core. Strict is the same checker with strict mode on.
- Hunspell 1.7.6, the system libhunspell, with Jacob Thomas bn_BD 0.01 (2022-08-02, GPL-2.0-or-later, 87,639 dictionary lines). The Firefox add-on BCM Bengali (Bangladesh) Spellchecker 1.0.1 is those same aff and dic bytes. The add-on listing says GPL-2.0-only.
- Hunspell 1.7.6 with LibreOffice/dictionaries commit `6f1303d9eb03d1d6e0f8dcbfa9c007e651a932ea` (2025-10-23, GPL-2.0-or-later). The dic file hashes to the same value as the 2022 dictionary. The aff file adds an `ICONV` from decomposed য় to precomposed য়. LibreOffice uses this dictionary for bn_BD and bn_IN. The separate bn_IN files were removed in commit `1d83225` (2025-05-10) because they were copies of bn_BD.
- Hunspell 1.7.6 with the Ankur Firefox add-on Bengali (Bangladesh) Dictionary 0.9b.2resigned1. The dictionary readme inside it says version 0.09b, 2016-04-18, 503,573 entries, and no affix rules. It is based on the Aspell list by Dr. Abhijit Das and Taneem Ahmed, extended by the Ankur group. GPL-2.0-or-later in the add-on's Copyright file.
- GNU Aspell 0.60.8.3 (LGPL-2.1) and aspell6-bn 0.01.1-1 (2004-08-24, GPL-2.0-or-later). `aspell dump master` lists 110,752 words. This is the original Ankur/Bengali Linux list. Aspell was built from the pinned tarball into the harness cache.
- BNLP `bnlp-toolkit` 4.4.1 (MIT), `BengaliSpellChecker` on symspellpy 6.10.2 (MIT). The loaded default dictionary has 791 entries.
- bhashabid 1.0.1 (MIT), published 2026-11-15. The loaded lexicon has 78,625 entries. Of the 78,737 lines in the packaged list, 78,584 are stems from the Jacob bn_BD dictionary with the affix flags removed. Its `is_known` also accepts a stem plus a suffix or a split compound, and suggestions only consider words whose length differs by at most one.
- cspell 10.7.0 (MIT) with `@cspell/dict-bn` 1.0.6 (GPL-3.0-only), a trie of `BengaliWordList_439.txt` from MinhasKamal/BengaliDictionary. The default English configuration was turned off. Ten suggestions were requested, without extra tie results.

On the Wikipedia pairs, non-strict bnspell catches fewer misspellings than Hunspell with either bn_BD affix file and fewer than Aspell: 78.1% against 88.9%, 88.7%, and 88.0%. LibreOffice also places the right word in the top 5 more often there, 76.9% against 74.5%. Strict mode catches 93.5% and puts the right word first 87.5% of the time, and it still marks none of the formal or informal sample. It rejects 5 of the 415 Wikipedia corrections.

Suggestion speed goes the other way. Hunspell's median on the Jacob and LibreOffice dictionaries is about 1 ms, Aspell's median is 0.4 ms, bhashabid's is about 1 ms, and cspell's is about 4 ms. BNLP's median is 0.01 ms. The WebAssembly checker takes about 40 ms median. Ankur is the slow column, over 100 ms median, because suggestions walk a flat list of half a million words. Hunspell's 95th percentile on the Jacob dictionary is 85 ms on the complex-word misses and 100 ms on the Wikipedia misses, against about 170 ms here.

The Jacob 2022 affix file and the LibreOffice affix file are not the same test. Same dic, different aff. LibreOffice accepts more of the listed corrections (93.5% and 94.5% against 85.8% and 88.0%) and flags fewer words in the formal sample (9 against 45). The 45 formal flags match an earlier run of the `hunspell` 1.7.5 binary on that dictionary. The usual policy here still flags none of those words, and its first suggestion is right more often on the complex-word list (76.5% against 66.1%).

Ankur's list contains many of the spellings this eval counts as wrong, including দক্ষিন and ক্ষতিগ্রস্থ, so it catches 58.9% and 53.5% of the misspellings. Aspell's 2004 list accepts 57.8% of the Wikipedia corrections and puts the right word first for 29.4% of those pairs. BNLP's 791-word list rejects almost every real word and almost never suggests the listed correction. bhashabid accepts 97.0% of the complex-word corrections and 92.3% of the Wikipedia corrections, with 31 formal false positives, and its first suggestion is the listed correction 58.1% and 45.3% of the time. cspell marks 1 formal word and 5 informal words, and it catches 44.7% and 37.6% of the misspellings.

Google Docs and Microsoft Word were not called. `packages/bengali-spell-checker/eval/compare/manual-protocol.md` is the hand procedure: the first 50 Wikipedia pairs and `eval/data/correct-text.txt`. Avro Keyboard and OpenBangla suggest words from Latin phonetic keystrokes, so they were not scored on Bengali-script typos. Upstream pyspellchecker ships no Bengali word list.

Checksums, the download steps, and the command are in `packages/bengali-spell-checker/eval/compare/README.md`. Third-party files stay in that directory's gitignored cache.
