Bengali Spell Checker {{version}}: Bengali word lists

Plain UTF-8 text, one word per line, Unix line endings, no byte order mark.
Every line is a spelling that Bengali Spell Checker accepts in its default mode.

Files
  bn_BD-words.txt         every accepted form the dictionary generates. Words
                          seen in Bengali Wikipedia come first, most frequent
                          first; the rest follow in Unicode order.
  bn_BD-words-common.txt  only the words seen in Bengali Wikipedia, most
                          frequent first. Use this one, or its first lines,
                          for tools with a size limit.
  NOTICE.txt              where the words come from, and the licenses
  LICENSE                 GNU General Public License, version 3
  licenses/bn_BD/         notices of the original bn_BD dictionary

The full list is large because Bengali attaches many endings to each word.
It does not include every compound the full checker accepts.
If a program can use Hunspell dictionaries, use bn_BD-hunspell.zip instead:
it is much smaller and also handles compounds.

To keep only the most common words, take the first lines, for example:
  head -n 50000 bn_BD-words-common.txt > bn_BD-50000.txt

Install instructions:
https://github.com/habibium/bengali-spell-checker/blob/main/docs/dictionary-install.md
