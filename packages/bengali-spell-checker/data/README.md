# Dictionary source files

`pnpm build:dictionary` reads these lists and the Hunspell files under `dictionaries/`. Lines starting with `#` are comments. A word may end with `/flag` to attach an affix class.

- `extra-words.txt` — common words missing from the source dictionary.
- `wiki-standard.txt` — standard spellings found from Bengali Wikipedia frequency and reviewed.
- `names.txt` — proper nouns (people, places, organizations), base forms.
- `variants.txt` — `variant<TAB>standard`. The variant is added to the dictionary; the standard is the Academy form.
- `word-frequency.tsv` — the 100,000 most common words the built dictionary accepts, `word<TAB>count`, most frequent first. `build:dictionary` copies it next to the aff/dic as `bn_BD.freq`, without the comment line. Derived from Bengali Wikipedia (CC BY-SA 4.0), https://dumps.wikimedia.org/bnwiki/.
- `generated/bnwiki-freq.tsv` — full Wikipedia counts (`word`, `count`, `doc_count`). Gitignored. Produced by `python3 -I tools/wiki_frequency.py`. `pnpm build:frequency` filters it into `word-frequency.tsv` (document count at least 3).
