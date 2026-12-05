# Hand check for Google Docs and Microsoft Word

Do not script the proofing service, and do not use an API. The comparison is what a person sees in a new document.

Use one Google account and one Word installation. Record the product and the version (Docs needs none beyond the date you opened it; Word needs the version from File, Account). Record the date. Turn off any personal dictionary and do not click "add to dictionary" during the session. Set the proofing language to Bengali (Bangladesh). In Word, count spelling marks and ignore grammar marks when the two are visually distinct; if they are not, say so.

The sample is the first 50 data rows of `packages/bengali-spell-checker/eval/data/wiki-typos.tsv`. They are listed here so the sample stays fixed.

| # | Misspelling | Correction |
|---|---|---|
| 1 | ভৌগলিক | ভৌগোলিক |
| 2 | নীচে | নিচে |
| 3 | জানুয়ারী | জানুয়ারি |
| 4 | কারন | কারণ |
| 5 | পরিমান | পরিমাণ |
| 6 | নীচের | নিচের |
| 7 | দক্ষিন | দক্ষিণ |
| 8 | গ্রহন | গ্রহণ |
| 9 | নির্মান | নির্মাণ |
| 10 | ধারন | ধারণ |
| 11 | আক্রমন | আক্রমণ |
| 12 | ক্ষতিগ্রস্থ | ক্ষতিগ্রস্ত |
| 13 | শ্রেণীবিভাগ | শ্রেণিবিভাগ |
| 14 | কতৃক | কর্তৃক |
| 15 | গ্রীষ্মমন্ডলীয় | গ্রীষ্মমণ্ডলীয় |
| 16 | আইনজীবি | আইনজীবী |
| 17 | চলচিত্র | চলচ্চিত্র |
| 18 | সম্বলিত | সংবলিত |
| 19 | জন্মগ্রহন | জন্মগ্রহণ |
| 20 | আভ্যন্তরীণ | অভ্যন্তরীণ |
| 21 | চাকুরী | চাকরি |
| 22 | ভ্রমন | ভ্রমণ |
| 23 | মন্ত্রনালয় | মন্ত্রণালয় |
| 24 | খন্ডে | খণ্ডে |
| 25 | সাধারনত | সাধারণত |
| 26 | আবিস্কার | আবিষ্কার |
| 27 | নামকরন | নামকরণ |
| 28 | সম্পূর্ন | সম্পূর্ণ |
| 29 | পুর্ব | পূর্ব |
| 30 | বানিজ্য | বাণিজ্য |
| 31 | অনুর্ধ্ব | অনূর্ধ্ব |
| 32 | ইংরেজী | ইংরেজি |
| 33 | কন্ঠশিল্পী | কণ্ঠশিল্পী |
| 34 | ঘন্টা | ঘণ্টা |
| 35 | জনগন | জনগণ |
| 36 | খেলোয়ার | খেলোয়াড় |
| 37 | জরুরী | জরুরি |
| 38 | পন্য | পণ্য |
| 39 | বন্টন | বণ্টন |
| 40 | দক্ষিনে | দক্ষিণে |
| 41 | পোষাক | পোশাক |
| 42 | প্রমান | প্রমাণ |
| 43 | সনাক্ত | শনাক্ত |
| 44 | সম্পুর্ন | সম্পূর্ণ |
| 45 | মূল্যায়ণ | মূল্যায়ন |
| 46 | শ্রেণীবিন্যাস | শ্রেণিবিন্যাস |
| 47 | হুগলী | হুগলি |
| 48 | অন্তর্ভূক্তির | অন্তর্ভুক্তির |
| 49 | আনুষাঙ্গিক | আনুষঙ্গিক |
| 50 | গবেষনা | গবেষণা |

For each row, type the misspelling on its own line. Record whether it is marked, and if it is, the suggestion list in the order shown, up to five. Then type the correction on its own line and record whether it is marked. Do not accept a suggestion before you have written the list down.

Score the 50 rows as follows.

- Correct spelling accepted: corrections that are not marked, divided by 50.
- Misspelling caught: misspellings that are marked, divided by 50.
- Right fix first: rows whose first suggestion is the correction, divided by 50. An unmarked misspelling counts as a miss.
- Right fix in the top 5: rows whose correction appears in the first five suggestions, divided by 50.
- Among caught: the same two suggestion counts divided by the number of marked misspellings.

Then open `packages/bengali-spell-checker/eval/data/correct-text.txt`, skip lines that start with `#`, and paste the rest into a new document in the same language. Write down every marked word. The project's tokenizer counts 294 Bengali word tokens in that file. False positives are the number of marked tokens divided by 294. If a word is marked more than once, count each occurrence. If Word and Docs split words differently, keep their split and record the denominator you used.

Optional, and separate from the required sample: do the same with `eval/data/informal-text.txt` (127 tokens under the project's tokenizer). That file is informal Bangladeshi spelling on purpose, so a high false-positive count there means the product rejects that spelling, not that the file is full of typos.
