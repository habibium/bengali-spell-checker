# Spelling review of science-text.txt

`science-text.txt` should hold only correct Bangla Academy spellings, so that every word the checker flags in it is a false positive. The sentences were copied from Bengali Wikipedia and an earlier pass changed some words to the Academy form without a check. This review checked that pass and the words the checker still flagged.

## How it was checked

- Every block's revision was fetched from bn.wikipedia.org (`action=parse&oldid=…`) and each of the 645 lines was aligned word by word with the rendered article text. All 645 lines were found in their source revision; none were missing.
- The alignment found 74 word edits from the earlier pass, plus one dropped romanization (`t ki m tri`).
- `pnpm eval --verbose` listed 452 distinct words flagged on the science text in strict mode (the default-mode list is a subset).
- Each edit and each flagged word was judged against the Academy spelling rules (i/ī and u/ū in tatsama and non-tatsama words, no ষ or ণ in foreign words, ং in non-tatsama words, no word-final visarga, অনুসর্গ written apart), the project's `data/variants.txt` (variant → Academy form), and how often each form appears in Bengali Wikipedia (`data/generated/bnwiki-freq.tsv`, occurrences; phrase counts from the search API, articles).
- Loanword transliterations and coined technical terms were left alone when the form appears in Bengali Wikipedia and no Academy rule decides it (for example এনথ্যালপি, ফর্ম্যাট, অথোরিটি). They were changed only when the form is a near-unique typo of a much more common spelling.

## Counts

| | Earlier edits (74) | Flagged words (452) | Total |
|---|---|---|---|
| (a) correct, left alone | 73 | 375 | 448 |
| (b) wrong, fixed | 1 | 67 | 68 |
| (c) uncertain, left for a native speaker | 0 | 10 | 10 |

সূত্রাবলি is both an earlier edit and a flagged word; it is correct (Academy -আবলি). The (b) fixes changed 97 word occurrences.

Science false positives, built dictionary (strict in brackets): 4.8% (5.5%), 512 (578) of 10,601 words before; 4.6% (4.7%), 491 (500) of 10,603 words after. Thirteen corrected forms are still flagged because the dictionary lacks them (for example বাহ্যাবরণ, হলোসিন, ফেরাইট); those are now true false positives.

## (b) Fixed

Counts are Bengali Wikipedia occurrences, old form → new form.

| Old | New | Evidence |
|---|---|---|
| বিদ্যুত | বিদ্যুৎ | variants.txt; tatsama ৎ; 343 → 9,135 |
| দেয়া | দেওয়া | variants.txt; 12,750 → 64,024 |
| নেয়া | নেওয়া | variants.txt; 3,777 → 15,675 |
| ডিগ্রী | ডিগ্রি | foreign word takes ি; variants.txt; 4,489 → 19,920 |
| আরো | আরও | variants.txt; 21,811 → 106,557 |
| তৈরী, তৈরীর | তৈরি, তৈরির | non-tatsama takes ি; variants.txt; 6,545 → 89,453 |
| ঘটনাবলীতে | ঘটনাবলিতে | Academy -আবলি; variants.txt |
| শীট | শিট | foreign word takes ি; variants.txt |
| কোনও | কোনো | variants.txt; 22,403 → 53,317 |
| পেশী, পেশীতে | পেশি, পেশিতে | both forms tatsama, so Academy takes ি; variants.txt |
| অসঙ্গতি | অসংগতি | সম্ + গত = সংগত (Academy); variants.txt |
| যুক্তিসঙ্গত | যুক্তিসংগত | same rule; variants.txt |
| সারণীগুলোতে | সারণিগুলোতে | Academy সারণি; variants.txt |
| ভেঙ্গে | ভেঙে | non-tatsama ঙ; variants.txt; 2,685 → 9,079 |
| এসিড | অ্যাসিড | Academy অ্যা for English /æ/; variants.txt; 1,089 → 5,381 |
| নীচে, নীচের | নিচে, নিচের | নিচ "below" vs নীচ "mean"; variants.txt |
| গ্রীক | গ্রিক | foreign word takes ি; variants.txt |
| ট্যাঙ্কের, ট্যাঙ্কটি | ট্যাংকের, ট্যাংকটি | ং in non-tatsama words; variants.txt |
| জানুয়ারী | জানুয়ারি | variants.txt; 6,899 → 31,448 |
| মূলতঃ | মূলত | no word-final visarga; variants.txt |
| বাড়ীর | বাড়ির | non-tatsama takes ি; variants.txt |
| খ্রিষ্টাব্দ | খ্রিস্টাব্দ | no ষ in foreign words; variants.txt |
| খ্রিষ্টান | খ্রিস্টান | earlier pass fixed ী but kept ষ; 846 → 8,583 |
| লিঙ্ক | লিংক | ং in non-tatsama words; variants.txt |
| কোম্পানী, কোম্পানীর | কোম্পানি, কোম্পানির | foreign word takes ি; variants.txt; 1,117 → 13,385 |
| ডাটা | ডেটা | variants.txt; 967 → 3,259; the earlier pass already used ডেটাবেস |
| দাবী | দাবি | non-tatsama takes ি; variants.txt; 2,335 → 22,767 |
| কন্ডাক্টার | কন্ডাক্টর | 1 → 219 |
| ইটট্রিয়াম | ইট্রিয়াম | doubled ট; 1 → 124 |
| আয়নিকরণ | আয়নীকরণ | -ীকরণ (চ্বি); the file also uses আয়নীকরণ; 52 → 101 |
| ব্যহ্যাবরণ | বাহ্যাবরণ | বাহ্য + আবরণ; ব্যহ্য is not a word (0 vs 57 for বাহ্য) |
| বাহুদ্বারা, কর্ণদ্বারা | বাহু দ্বারা, কর্ণ দ্বারা | দ্বারা is an অনুসর্গ, written apart; the file has চিহ্ন দ্বারা |
| ফেরিট | ফেরাইট | ferrite; 2 → 35 |
| আপেক্ষক | অপেক্ষক | "function"; the file uses অপেক্ষক elsewhere; 3 → 390 |
| ঘোঁচাত | ঘোচাতে | no such inflection; ঘোচানো → ঘোচাতে |
| স্পিণ্ডল | স্পিন্ডল | no ণ in foreign words; 9 → 140 |
| চুলকানিসৃষ্টিকারি | চুলকানিসৃষ্টিকারী | -কারী suffix |
| নিউক্লেইক | নিউক্লিক | nucleic; 4 → 337 |
| সাধারান | সাধারণ | 1 → 52,544 |
| কমপজিশন | কম্পোজিশন | 2 → 175 |
| ওফ | অফ | "of"; the next sentence has অফ; 36 → 65,725 |
| ইনভেস্টিগেশান | ইনভেস্টিগেশন | 3 → 279 |
| এক্সটেনশানগুলি | এক্সটেনশনগুলি | 2 → 14; এক্সটেনশন 511 |
| এরিস্টটলিয় | এরিস্টটলীয় | -ীয় suffix; 2 → 39 |
| ওয়িলসের | ওয়াইলসের | Andrew Wiles; 1 → 7 (ওয়াইলস 30) |
| চিরায়িত | চিরায়ত | 13 → 571 |
| কনটিয়ামের | কন্টিনিউয়ামের | continuum; 1 → 2 (কন্টিনিউয়াম 10) |
| হলোসিন্ | হলোসিন | no word-final hasant; 1 → 152 |
| গিবস্ | গিবস | no word-final hasant; 2 → 247 |
| উলম্ব | উল্লম্ব | উৎ + লম্ব; 188 → 1,274 |
| বাগানগুলো্য়ও | বাগানগুলোতেও | broken vowel sign in the source |
| বাগানবিলাশ | বাগানবিলাস | বিলাস; 1 → 16 |
| শ্লেটপাথরের | স্লেটপাথরের | no শ in foreign "slate"; স্লেট 234 vs শ্লেট 8 |
| সুসঙ্গবদ্ধ | সুসংবদ্ধ | not a word; 2 → 71 |
| পার্সোন্যাল | পার্সোনাল | 4 → 261 |
| কপ্লিমেন্টারি | কমপ্লিমেন্টারি | complementary; 3 → 14 |
| হ্যাটিভিস্ট | হ্যাকটিভিস্ট | hacktivist; 1 → 13 |
| সাবস্থ | সাব্যস্ত | দোষী সাব্যস্ত; 10 → 2,553 |
| স্পাক | স্পিক | Speak & Spell; 7 → 98 |
| ভিএলআইডব্লিও | ভিএলআইডাব্লিউ | VLIW; the next line uses ভিএলআইডাব্লিউ |
| সুপারসারালার | সুপারস্কেলার | superscalar; 1 → 4 |
| এইসবিগ্যারেরে | এইসবিগ্যারের | genitive of the company name এইসবিগ্যারে, as the previous source sentence spells it |

## (c) Left for a native speaker

The file still has the first form. Counts are Bengali Wikipedia occurrences unless marked as articles.

| Now | Alternative | For the current form | For the alternative | Sentence |
|---|---|---|---|---|
| দেয়ালের | দেওয়ালের | দেয়াল 2,262 vs দেওয়াল 403; variants.txt has no entry for দেয়াল | strict mode flags it as the variant দেয়া plus a suffix and suggests দেওয়াল | গর্তের দেয়ালের আড়ালে অবস্থান করে … |
| পরবর্তীতে (4) | পরবর্তীকালে | 34,369 uses; the spelling is not wrong, the objection is to usage | variants.txt maps it to পরবর্তীকালে (11,559) | এই দম্পতি পরবর্তীতে একটি বিখ্যাত বংশধারা রেখে যান। |
| অপ্টিমাইজেশন (3) | অপটিমাইজেশন | 147 vs 41 | variants.txt lists অপটিমাইজেশন | এই ধরনের বিন্যাসকে অপ্টিমাইজেশন সমস্যা … বলা হয়। |
| যুদ্ধবন্দীদেরকে | যুদ্ধবন্দিদেরকে | বন্দী 5,741 vs বন্দি 2,226; Sanskrit বন্দিন্ gives বন্দী | variants.txt lists যুদ্ধবন্দি; Academy prefers ি when both are valid | গুলাগ নীতি অনুযায়ী যুদ্ধবন্দীদেরকে দাস ও শ্রমিক হিসেবে ব্যবহার করে … |
| প্রসেশনারী | প্রসেশনারি | the article title (পাইন প্রসেশনারী); 6 vs 1 | foreign words take ি | পাইন প্রসেশনারী নিয়ন্ত্রণের উপায়গুলোর মধ্যে … |
| ত্রিপডের | ট্রাইপডের | 2 | ট্রাইপড 23 vs ত্রিপড 5 | সাবটেন্স বারটি স্টেশনের একটি ত্রিপডের উপরে বসানো হয় … |
| এইসমস্ত | এই সমস্ত | 38 articles | phrase in 1,046 articles | বলা যেতে পারে,এইসমস্ত ক্ষেত্রে পৃথকীকরণ সীমানাটি অদৃশ্য। |
| সেইসকল | সেই সকল | 43 articles | phrase in 282 articles | … সেইসকল উৎস বা বস্তু কে স্বপ্রভ … বলে। |
| ক্ষুদ্রআবাসগুলিতে | ক্ষুদ্র আবাসগুলিতে | a one-off coinage for "microhabitats"; Academy joins compounds | no sandhi across the join; the phrase is not attested either way | ক্রিপ্টোফুনা হলো এমন প্রাণিকুল যারা সুরক্ষিত বা গোপন ক্ষুদ্রআবাসগুলিতে বিদ্যমান। |
| একআইআইএস | এআইএস? | garbled in the source; the meaning is unclear | probably "an AIS"; এআইএস 33 | … একটি AIS বিশ্লেষণের জন্য পরিমার্জিত একআইআইএস এর সম্পূর্ণ AIS পরিচালনা করতে পারে। |

## Not covered

Only the earlier edits and the words the checker flags were judged. A non-Academy form that the checker accepts (for example কোন used for "any", where Academy writes কোনো) was not searched for. The flagged words judged (a) are mostly technical terms, names and loanwords missing from the dictionary; শেষদিকের and ভীষণরকম were kept joined because the joined forms are as common as the split ones (71 and 11 articles against 96 and 5).
