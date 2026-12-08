Bengali Spell Checker {{version}}: Hunspell dictionary for Bengali (bn_BD)

A Bengali (Bangla) spelling dictionary that follows Bangla Academy spelling.
It accepts common older spellings (for example শ্রেণী as well as শ্রেণি),
names, and common loanwords. The files are UTF-8.

Files
  bn_BD.aff, bn_BD.dic   the dictionary, for any program that uses Hunspell
  NOTICE.txt             where the words come from, and the licenses
  LICENSE                GNU General Public License, version 3
  licenses/bn_BD/        notices of the original bn_BD dictionary

Install instructions for each system:
https://github.com/habibium/bengali-spell-checker/blob/main/docs/dictionary-install.md

Differences from the Bengali Spell Checker app and library
Hunspell cannot do everything the full checker does. In particular:
  - suggestions are not ranked by how common a word is;
  - compound words (for example a word plus ভিত্তিক or মুক্ত) are accepted
    only where Hunspell's compound rules allow it;
  - there is no strict mode that flags older spellings.

Report wrong or missing words at
https://github.com/habibium/bengali-spell-checker/issues
