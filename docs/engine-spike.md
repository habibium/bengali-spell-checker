# Engine spike

Measured on 2026-11-30 to choose the Rust spell engine. Host: 12th Gen i5-12400 (12 threads), 15 GiB RAM, 9.4 GiB of swap in use when the nspell run started. nspell 2.1.5 on Node v24.20.0. Rustc 1.101.0-nightly (7df81381d 2026-10-14), release profile, no nightly features. The nspell column is `pnpm eval` from that session. `BENCHMARKS.md` records an earlier speed row (7.7 s load, 432 MB, suggest p95 313 ms). The accuracy percentages match. Use the timings in this file.

The dictionary is the built `packages/bengali-spell-checker/dictionary/bn_BD.{aff,dic}` from that same `pnpm eval`: 87,640 source entries became 79,655 stems (2,177 affix rules, 111 `REP` pairs). `SET UTF-8`, `FLAG UTF-8`, `TRY`, `CIRCUMFIX`, `REP`, `MAP`, `PFX`, `SFX`. Every engine sees input after the same normalization as `src/normalize.ts`: NFC, then strip U+200B, U+200C, U+200D, and U+FEFF. U+09DC, U+09DD, and U+09DF are composition exclusions, so ড়, ঢ়, and য় stay a base letter plus U+09BC. A word ending in য় ends in U+09BC.

## Setup

Workspace root `Cargo.toml`, `members = ["crates/*"]`, resolver 3, edition 2024. The spike crate `crates/engine-spike` was removed in favor of `crates/bengali-spell-checker` and `bnspell eval`. `target/` is gitignored. Dictionary output, `forms.txt`, and the FST files live in the gitignored `dictionary/` directory.

```sh
pnpm --filter bengali-spell-checker build:dictionary
pnpm --filter bengali-spell-checker dump:forms
cargo run --release -p bnspell-cli -- eval
pnpm eval
```

The measurements below were taken with `crates/engine-spike` before that crate was removed. `bnspell eval` reruns the spellbook column.

`dump:forms` loads the built aff/dic with nspell the same way `src/checker.ts` does and writes every key of nspell's word map, normalized, sorted, one per line, to `dictionary/forms.txt`. This run wrote 5,377,658 forms in 13.7 s. `nspell.correct` rejected 0 of those keys. None of the keys contained a surrogate. For these BMP strings, JavaScript's default sort is UTF-8 byte order, which is what `fst::SetBuilder` requires.

`spellbook` loads the aff/dic with spellbook 0.4.2. The measured suggester is `Dictionary::suggest`, with n-gram suggestions left on (`ngram 1` in the log). `SPELLBOOK_NGRAM=0` turns them off; this table is the n-gram-on run. `fst-build` builds an `fst::Set` (fst 0.4.7, feature `levenshtein`) from `forms.txt`, writes `forms.fst`, then compresses `forms.fst` and `forms.txt` with `zstd -19 -T2` and `xz -9 -T2`. The thread count leaves the compressed size unchanged. `fst` reads `forms.fst` into memory. `fst-mmap` maps it with memmap2 0.9.12 and times `check` only.

FST suggestions, limit 10, in this order:

1. One `REP` substitution at each match site. Each hit is a single substitution; successive rules are not applied to it. Empty and identity pairs are skipped. Hits that are in the set are sorted by Unicode-scalar Levenshtein distance, then by UTF-8 bytes.
2. The `fst` Levenshtein automaton at distance 1. The stream is already in byte order, so the first hits of that tier are the ones kept.
3. Distance 2, only if the list is still shorter than 10.

The query itself is dropped. Eval suggestions use the same limit of 10 as `eval/run.ts`.

Eval data matches `eval/run.ts`. `complex-words.txt`: unique single-word `misspelling - correction` pairs, split once on ` - `, phrases skipped, 626 pairs. `eval/data/correct-text.txt` and `eval/data/informal-text.txt`: tokenize Bengali runs as in `src/tokenize.ts`, drop a run that contains a digit. 294 formal tokens, 127 informal. A false positive is a token the engine rejects. "Right fix" compares normalized suggestions with the normalized correction. Top 1 is suggestion 0. Top 5 is any of the first 5. The denominator is all 626 pairs. Suggest timings are the caught misspellings only. The percentile index is `min(len - 1, floor(len * p))`. Check timings are 200 repeats over the 294 formal tokens. The forms sample is 200,000 indexes chosen with Floyd sampling, SplitMix64, seed `0x20261130`. The full scan runs when the sample's check time projects to at most 600 s.

nspell memory is the V8 heap `pnpm eval` prints (`node --expose-gc`, then rounded to MB). Rust memory is `VmRSS` minus a baseline taken after the eval inputs are loaded and before the dictionary or FST is loaded, plus `VmHWM`.

## Results

| Metric | nspell | spellbook 0.4.2 | FST (fst 0.4.7) |
|---|---|---|---|
| Correct spelling accepted (626 pairs) | 575 (91.9%) | 575 (91.9%) | 575 (91.9%) |
| Misspelling caught | 548 (87.5%) | 548 (87.5%) | 548 (87.5%) |
| Right fix is first suggestion | 380 (60.7%) | 400 (63.9%) | 299 (47.8%) |
| Right fix in the top 5 | 414 (66.1%) | 450 (71.9%) | 309 (49.4%) |
| False positives, formal (294) | 1 (0.3%), কিনে | 1 (0.3%), কিনে | 1 (0.3%), কিনে |
| False positives, informal (127) | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) |
| Accept/reject vs nspell | — | 0 disagreements | 0 disagreements |
| Expanded forms accepted | 5,377,658 / 5,377,658 | 4,746,330 / 5,377,658 (88.3%) | 5,377,658 / 5,377,658 |
| Forms sample accepted (200,000) | — | 176,535 (88.3%) | 200,000 |
| Load | 4.1 s | 0.015262 s | 0.001230 s |
| Memory after load | 435 MB V8 heap | RSS +7,655,424 (HWM 12,685,312) | RSS +2,727,936 (HWM 5,955,584) |
| Check, per word | 0.2 µs | 3.302979 µs | 0.344936 µs |
| Suggest, median / p95 | 2 / 293 ms | 29.613654 / 73.721973 ms | 0.796729 / 2.040983 ms |
| Structure build | the load above | the load above | 2.934099 s |
| Full forms scan, check time | — | 81.045276 s | 4.001154 s |
| Bytes on disk | aff+dic 2,186,708 | aff+dic 2,186,708 | fst 2,589,918 |
| Download size | aff+dic as above | aff+dic as above | zstd 1,117,977; xz 1,093,560 |
| mmap load | — | — | 0.002925 s |
| mmap RSS | — | — | +139,264 after map; 5,804,032 after check (HWM 5,804,032) |
| mmap check, per word | — | — | 0.496048 µs |

Accept/reject was compared word by word: 294 formal tokens, 127 informal tokens, and both sides of 626 pairs. spellbook and the FST made the same decision as nspell on every one, including the shared false positive কিনে. Among the 548 caught misspellings, spellbook's top-1 hit agreed with nspell on 490 (both 361, nspell only 19, spellbook only 39) and its top-5 hit agreed on 486 (both 401, nspell only 13, spellbook only 49).

spellbook's load time is `Dictionary::new` only. Reading the aff and dic took another 0.003118 s. The FST load time includes reading `forms.fst` into a `Vec`. The mmap figure is a warm page cache: `fst-build` had just written the file. The 139,264 byte RSS increase is the map itself, before the check bench faults pages in.

`forms.txt` is 195,498,574 bytes (zstd 11,822,457, xz 9,445,204). It is the build input. The file to ship is `forms.fst`. Compressing all four files took 127.843 s, on top of the 2.934 s build. The build inserted 5,377,658 keys and 0 duplicates. RSS around the build went from 2,740,224 to 8,876,032, HWM 10,719,232. aff is 79,712 bytes and dic is 2,106,996.

Of the 548 caught misspellings, the labeled correction is in the FST for 513, within character distance 1 for 363, within distance 2 for 489, and equal to one `REP` rewrite for 309. The automaton returned `TooManyStates` on 0 queries. `REP` left every list shorter than 10, so distance 2 ran for all 548. 180 of the 548 lists were empty. 118 further suggestions, on 99 words, are suffixes of the query (`ক`, `দ্র`, `পোষ`, and similar). None of those 118 is the labeled correction. All 309 top-5 hits are `REP` rewrites.

A small-set check shows the same automaton behavior off this dictionary. Against `{cat, cot, ক, কখ, খ, অত্যধিক, অনুকূল}`:

- `cut` at distance 1 returns `cat` and `cot`.
- `ক` at distance 1 returns `ক`. `খ` at distance 1 returns `খ`.
- `কখ` at distance 1 returns `খ`.
- `অনুকুল` and `অত্যাধিক` return nothing at distance 1 and at distance 2. `অনুকূল` and `অত্যধিক` are in the set at character distance 1.

In fst 0.4.7 each character's UTF-8 sequence is written to `next[lead]`, and a later character with the same lead byte replaces that transition. Bengali letters are all lead byte 0xE0, so a query longer than one letter keeps a transition only for its last letter.

spellbook rejects 631,328 expanded forms (11.7%). The printed misses are stacked suffixes (`অংশগ্রহণকারীসহটা`, `অংশগ্রহণকারীমুক্তই`, `অক্ষমতাওয়ালাগুলি`, and the same pattern through the rest of the scan). The longest form is 99 bytes, under spellbook's 360-byte limit. Eval accept/reject stays in agreement across that gap: 0 disagreements, as in the table.

## Aff features

spellbook 0.4.2 parses `FLAG`, `TRY`, `CIRCUMFIX`, `REP`, `MAP`, `PFX`, and `SFX` from this file. `FLAG UTF-8` is the flag mode it loaded. Unknown directives are skipped with no error. The only skipped directive here is `SET`. The file is UTF-8, and the parser already treats the text as Unicode.

`MAP` is parsed. `parse_table1` keeps the first whitespace-separated token of each row. The three built rows still contain the source file's comments, so those tokens are `য়(য়)(character`, `ড়(ড়)("fi"`, and `ঢ়(ঢ়)("fi"`. The eval suggestions contain no Latin text from those comments. Morphological fields after an affix replacement are ignored; this aff has 0 such fields. This aff has no `PHONE`, `ICONV`, `ONLYINCOMPOUND`, or `FORBIDDENWORD` lines. spellbook 0.4.2 has no `PHONE` support. nspell's word map has no forbidden or compound-only keys in this build, which is why all 5,377,658 keys are accepted words.

## Recommendation

Build the Rust engine on spellbook 0.4.2. On this dictionary it makes the same accept/reject decision as nspell on every eval word, and it puts the labeled fix first more often (400/626 against 380/626) and in the top 5 more often (450/626 against 414/626). It loads the 2,186,708-byte aff/dic in 0.015262 s at RSS +7,655,424. nspell spends 4.1 s and 435 MB of heap expanding the same file to 5,377,658 forms. Check at 3.302979 µs/word is about 300,000 words per second. Suggest median is 29.6 ms where nspell prints 2 ms, and the 95th percentile is 73.7 ms where nspell prints 293 ms.

The FST is the exact membership index for those 5,377,658 forms: 2,589,918 bytes on disk, 1,093,560 bytes with xz, 0.001230 s to load, 0.344936 µs per lookup, RSS +2,727,936. Its suggestion quality in this spike is the `REP` list: distance 1 and 2 added no labeled correction. 489 of the 548 corrections sit within character distance 2 of the misspelling. Surfacing those neighbors takes a different suggester than fst 0.4.7's automaton.
