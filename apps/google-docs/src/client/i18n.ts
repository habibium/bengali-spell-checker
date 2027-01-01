import type { Lang, SectionKind } from "../shared/protocol.ts";

export const REPOSITORY = "https://github.com/habibium/bengali-spell-checker";

export interface Strings {
  number: (value: number) => string;
  // Shared with apps/browser-extension/src/shared/i18n.ts; test/strings.test.ts keeps them equal.
  strict: string;
  strictHelp: string;
  language: string;
  dictionary: string;
  settingsTitle: string;
  newWord: string;
  add: string;
  removeButton: string;
  remove: (word: string) => string;
  noWords: string;
  lookingUp: string;
  noSuggestions: string;
  suggestionsFor: (word: string) => string;
  variantNote: string;
  ignore: string;
  addWord: string;
  engineFailed: string;
  // Only in this add-on.
  dictionaryHelp: string;
  privacy: string;
  source: string;
  loading: string;
  reading: string;
  count: (count: number) => string;
  countNone: string;
  noBengali: string;
  checkAgain: string;
  tryAgain: string;
  variantTag: string;
  place: (index: number, total: number) => string;
  previous: string;
  next: string;
  show: string;
  replace: string;
  replaceAll: (count: number) => string;
  replacing: string;
  replaced: (from: string, to: string) => string;
  replacedAll: (count: number, from: string, to: string) => string;
  skipped: (count: number) => string;
  stale: string;
  shown: (word: string) => string;
  showFailed: string;
  replaceFailed: string;
  readFailed: string;
  saveFailed: string;
  ignored: (word: string) => string;
  wordAdded: (word: string) => string;
  wordRemoved: (word: string) => string;
  sections: Record<Exclude<SectionKind, "body">, string>;
}

const bnDigits = new Intl.NumberFormat("bn-BD");
const enDigits = new Intl.NumberFormat("en");

export const bn: Strings = {
  number: (value) => bnDigits.format(value),
  strict: "স্ট্রিক্ট মোড",
  strictHelp: "চালু থাকলে বাংলা একাডেমির প্রমিত বানান থেকে আলাদা বানানেও দাগ পড়ে।",
  language: "ভাষা",
  dictionary: "আমার অভিধান",
  settingsTitle: "সেটিংস",
  newWord: "নতুন শব্দ",
  add: "যোগ করুন",
  removeButton: "মুছুন",
  remove: (word) => `${word} মুছে ফেলুন`,
  noWords: "এখনো কোনো শব্দ যোগ করা হয়নি।",
  lookingUp: "সাজেশন খোঁজা হচ্ছে…",
  noSuggestions: "কোনো সাজেশন নেই",
  suggestionsFor: (word) => `${word}-এর সাজেশন`,
  variantNote: "বাংলা একাডেমির প্রমিত বানান অন্যটি।",
  ignore: "এড়িয়ে যান",
  addWord: "অভিধানে যোগ করুন",
  engineFailed: "বানান যাচাই এখন কাজ করছে না।",
  dictionaryHelp: "এই তালিকার শব্দগুলোকে আর ভুল ধরা হবে না। তালিকাটি আপনার Google অ্যাকাউন্টেই সেভ থাকে।",
  privacy: "যাচাই হয় আপনার ব্রাউজারেই। ডকুমেন্টের লেখা Google আর আপনার ব্রাউজারের বাইরে কোথাও যায় না, আমাদের কাছেও না।",
  source: "সোর্স কোড ও লাইসেন্স",
  loading: "অভিধান লোড হচ্ছে…",
  reading: "ডকুমেন্ট পড়া হচ্ছে…",
  count: (count) => `এই ডকুমেন্টে ${bnDigits.format(count)}টি ভুল বানান`,
  countNone: "এই ডকুমেন্টে কোনো ভুল বানান নেই",
  noBengali: "এই ডকুমেন্টে কোনো বাংলা লেখা নেই",
  checkAgain: "আবার যাচাই করুন",
  tryAgain: "আবার চেষ্টা করুন",
  variantTag: "প্রমিত নয়",
  place: (index, total) => `${bnDigits.format(total)}টির মধ্যে ${bnDigits.format(index)} নম্বর`,
  previous: "আগেরটি",
  next: "পরেরটি",
  show: "ডকুমেন্টে দেখুন",
  replace: "বদলান",
  replaceAll: (count) => `${bnDigits.format(count)}টিই বদলান`,
  replacing: "বদলানো হচ্ছে…",
  replaced: (from, to) => `“${from}” বদলে “${to}” করা হয়েছে।`,
  replacedAll: (count, from, to) => `${bnDigits.format(count)}টি জায়গায় “${from}” বদলে “${to}” করা হয়েছে।`,
  skipped: (count) => `${bnDigits.format(count)}টি জায়গার লেখা এর মধ্যে পাল্টে গেছে, তাই সেখানে হাত দেওয়া হয়নি।`,
  stale: "লেখাটি এর মধ্যে পাল্টে গেছে, তাই কিছু বদলানো হয়নি। ডকুমেন্ট নতুন করে যাচাই করা হয়েছে।",
  shown: (word) => `“${word}” ডকুমেন্টে সিলেক্ট করা হয়েছে।`,
  showFailed: "জায়গাটি ডকুমেন্টে দেখানো গেল না।",
  replaceFailed: "শব্দটি বদলানো গেল না। ডকুমেন্টটি এডিট করার অনুমতি আছে কি না দেখুন।",
  readFailed: "ডকুমেন্ট পড়া গেল না।",
  saveFailed: "সেটিংস সেভ করা গেল না।",
  ignored: (word) => `“${word}” এড়িয়ে যাওয়া হয়েছে।`,
  wordAdded: (word) => `“${word}” অভিধানে যোগ করা হয়েছে।`,
  wordRemoved: (word) => `“${word}” অভিধান থেকে মুছে ফেলা হয়েছে।`,
  sections: { header: "হেডার", footer: "ফুটার", footnotes: "ফুটনোট" },
};

export const en: Strings = {
  number: (value) => enDigits.format(value),
  strict: "Strict mode",
  strictHelp: "Also flags spellings that differ from the Bangla Academy standard.",
  language: "Language",
  dictionary: "My dictionary",
  settingsTitle: "Settings",
  newWord: "New word",
  add: "Add",
  removeButton: "Remove",
  remove: (word) => `Remove ${word}`,
  noWords: "You have not added any words yet.",
  lookingUp: "Looking up suggestions…",
  noSuggestions: "No suggestions",
  suggestionsFor: (word) => `Suggestions for ${word}`,
  variantNote: "Bangla Academy prefers another spelling.",
  ignore: "Ignore",
  addWord: "Add to dictionary",
  engineFailed: "The spell checker is not working right now.",
  dictionaryHelp: "Words in this list are never flagged. The list is saved in your Google account.",
  privacy: "Checking happens in your browser. The document text goes nowhere except Google and your browser, and we never receive it.",
  source: "Source code and licenses",
  loading: "Loading the dictionary…",
  reading: "Reading the document…",
  count: (count) => `${enDigits.format(count)} ${count === 1 ? "misspelling" : "misspellings"} in this document`,
  countNone: "No misspellings in this document",
  noBengali: "This document has no Bengali text",
  checkAgain: "Check again",
  tryAgain: "Try again",
  variantTag: "Variant",
  place: (index, total) => `${enDigits.format(index)} of ${enDigits.format(total)}`,
  previous: "Previous",
  next: "Next",
  show: "Show in document",
  replace: "Replace",
  replaceAll: (count) => `Replace all ${enDigits.format(count)}`,
  replacing: "Replacing…",
  replaced: (from, to) => `Replaced “${from}” with “${to}”.`,
  replacedAll: (count, from, to) => `Replaced “${from}” with “${to}” in ${enDigits.format(count)} places.`,
  skipped: (count) =>
    `Left ${enDigits.format(count)} ${count === 1 ? "place" : "places"} alone because the text there has changed.`,
  stale: "That text has changed, so nothing was replaced. The document has been checked again.",
  shown: (word) => `Selected “${word}” in the document.`,
  showFailed: "Could not show that place in the document.",
  replaceFailed: "Could not replace the word. Check that you are allowed to edit this document.",
  readFailed: "Could not read the document.",
  saveFailed: "Could not save the settings.",
  ignored: (word) => `Ignoring “${word}”.`,
  wordAdded: (word) => `Added “${word}” to your dictionary.`,
  wordRemoved: (word) => `Removed “${word}” from your dictionary.`,
  sections: { header: "Header", footer: "Footer", footnotes: "Footnote" },
};

export const STRINGS: Record<Lang, Strings> = { bn, en };
