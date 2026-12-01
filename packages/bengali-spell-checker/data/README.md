# Dictionary source files

`pnpm build:dictionary` reads these lists and the Hunspell files under `dictionaries/`. Lines starting with `#` are comments. A word may end with `/noun` to attach the noun affix class.

- `additions.txt` — common words missing from the source dictionary.
- `wiki-standard.txt` — standard spellings found from Bengali Wikipedia frequency and reviewed.
- `names.txt` — proper nouns (people, places, organizations), base forms. Lines above `# From Wikidata labels (CC0), filtered by Wikipedia frequency` are hand-reviewed; `python3 -I tools/wikidata_names.py` regenerates everything below it from Wikidata (CC0), keeping tokens of four or more letters that appear in Bengali Wikipedia or the test corpora and are not a listed misspelling or a common confusion of a much more frequent word.
- `loanwords.txt` — common foreign words in Bengali script, base forms.
- `variants.txt` — `variant<TAB>standard`. The variant is added to the dictionary and copied to `bn_BD.variants`. The standard is the Academy form. Default mode accepts the variant. Strict mode flags it and suggests the standard.
- `removals.txt` — wrong spellings the source dictionary accepts. `word` forbids that surface form and is copied to `bn_BD.removals`. `word/stem` drops that stem, and every affixed form of it, from `bn_BD.dic`.
- `word-frequency.tsv` — the 100,000 most common words the built dictionary accepts, `word<TAB>count`, most frequent first. `build:dictionary` copies it next to the aff/dic as `bn_BD.freq`, without the comment line. Derived from Bengali Wikipedia (CC BY-SA 4.0), https://dumps.wikimedia.org/bnwiki/.
- `generated/bnwiki-freq.tsv` — full Wikipedia counts (`word`, `count`, `doc_count`). Gitignored. Produced by `python3 -I tools/wiki_frequency.py`. `pnpm build:frequency` filters it into `word-frequency.tsv` (document count at least 3).

`pnpm --filter bengali-spell-checker check:data` checks the line format, normalization, and duplicates, then checks that the built dictionary accepts every added word and rejects every removal.
