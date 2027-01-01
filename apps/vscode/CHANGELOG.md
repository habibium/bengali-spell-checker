# Changelog

## 0.4.3

- Flags পরিবর্তীতে, often typed for পরবর্তীতে, and suggests পরবর্তীকালে. পরিবর্তী on its own is still a word.
- Accepts ইউজ.

## 0.4.2

- The English name is now Bangla Spell Checker. Your settings and dictionary stay as they are.
- Finds words you spell by ear: বিসশবাসি now suggests বিশ্বাসী and বিশ্ববাসী, and গনতোনতরো suggests গণতন্ত্র.
- Accepts ছাপ্পান্ন, যতিচিহ্ন, স্বরচিহ্ন, সমাসবদ্ধ, গরীয়সী, ছাদবাগান, আনইনস্টল and টেলিমেট্রি.
- Flags যতিচিহ্ণ and মনিষী, which were accepted by mistake.

## 0.4.1

- Better suggestions: পাএি now suggests পাত্রী (এ typed for ত্র), and খ্রিষ্টাব্দ and its family are the standard spelling.
- Catches more real misspellings, including spellings that Bengali doesn't allow at all.
- Fewer false flags on everyday words: forms such as চায়ের, ভাইয়েরা and উনার, English loanwords in Bengali script, numbers such as আটশো and তিনশো, and words such as শব্দরূপ, সেটুকু, ডকস and ভিএস.
- The Bengali name is now বাংলা স্পেল চেকার.

## 0.4.0

- Strict mode is now on by default: widely used non-standard spellings are flagged and the Bangla Academy form is suggested first. Set `bengaliSpellChecker.strict` to `false` to accept them.
- Catches more real misspellings: about 300 forms ending in ী where the standard spelling ends in ি are no longer accepted, and dictionary entries that carried a stray দাঁড়ি were cleaned up.
- Strict mode no longer splits a name into smaller words to accept it.

## 0.3.0

- Fewer false flags on science and technical text: about 580 new science words and names, গুলো/গুলি plurals, the possessive র after a vowel, and ীয় adjectives such as নিউটনীয়.
- README: how to stop Code Spell Checker (cSpell) from marking Bengali words as unknown.

## 0.2.0

- New extension icon.

## 0.1.0

First public beta.

- Diagnostics for misspelled Bengali words, with a configurable severity and language list.
- Quick fixes for the top suggestions, the user dictionary, and workspace ignore words.
- Status bar count for the active document.
- Strict mode flags a widely used spelling and suggests the Bangla Academy form.
- The same extension runs in VS Code and in VS Code for the Web.
