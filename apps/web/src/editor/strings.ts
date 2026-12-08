export type Lang = "bn" | "en";

export interface EditorStrings {
  lang: Lang;
  number: (value: number) => string;
  skip: string;
  name: string;
  /** The project name in the other language, shown under the name. */
  tagline: string;
  taglineLang: Lang;
  home: string;
  homeHref: string;
  switchLabel: string;
  switchHref: string;
  toolsLabel: string;
  open: string;
  openTitle: string;
  save: string;
  saveTitle: string;
  copy: string;
  copyTitle: string;
  clear: string;
  clearTitle: string;
  toLight: string;
  toDark: string;
  loadFailed: string;
  retry: string;
  help: (shortcut: string) => string;
  undo: string;
  words: (count: number) => string;
  loading: string;
  loadingExtra: string;
  misspellings: (count: number) => string;
  previous: string;
  next: string;
  checking: string;
  clean: string;
  strict: string;
  strictTitle: string;
  strictHelp: string;
  stillLoading: string;
  noMore: string;
  noneFound: string;
  nothingToCopy: string;
  copied: string;
  copyFailed: string;
  nothingToSave: string;
  saved: (name: string) => string;
  cleared: string;
  opened: (name: string) => string;
  readFailed: string;
  added: (word: string) => string;
  addNotSaved: string;
  addFailed: string;
  draftTooLong: string;
  editorLabel: string;
  emptyTitle: string;
  emptyDetail: string;
  variantNote: string;
  lookingUp: string;
  noSuggestions: string;
  suggestionsFor: (word: string) => string;
  ignore: string;
  addWord: string;
  dictionaryCredit: string;
  license: string;
  newTab: string;
  defaultFile: string;
}

const bnDigits = new Intl.NumberFormat("bn-BD", { useGrouping: true });
const enDigits = new Intl.NumberFormat("en", { useGrouping: true });

export const bn: EditorStrings = {
  lang: "bn",
  number: (value) => bnDigits.format(value),
  skip: "লেখার জায়গায় যান",
  name: "বাংলা বানান যাচাই",
  tagline: "Bengali Spell Checker",
  taglineLang: "en",
  home: "মূল পাতায় ফিরুন",
  homeHref: "/",
  switchLabel: "English",
  switchHref: "/en/editor/",
  toolsLabel: "লেখা",
  open: "খুলুন",
  openTitle: "কম্পিউটার বা ফোন থেকে .txt ফাইল খুলুন",
  save: "সেভ",
  saveTitle: "লেখাটি .txt ফাইল হিসেবে সেভ করুন",
  copy: "কপি",
  copyTitle: "পুরো লেখা কপি করুন",
  clear: "মুছুন",
  clearTitle: "সব লেখা মুছে ফেলুন",
  toLight: "লাইট থিম চালু করুন",
  toDark: "ডার্ক থিম চালু করুন",
  loadFailed: "অভিধান লোড করা যায়নি।",
  retry: "আবার চেষ্টা করুন",
  help: (shortcut) =>
    `ভুল বানানের নিচে দাগ থাকে। পরামর্শ দেখতে ${shortcut} বা কনটেক্সট মেনু কী চাপুন। পরের ভুলে যেতে F8, আগের ভুলে যেতে Shift+F8 চাপুন।`,
  undo: "ফিরিয়ে আনুন",
  words: (count) => `${bnDigits.format(count)}টি শব্দ`,
  loading: "অভিধান লোড হচ্ছে",
  loadingExtra: "। লেখা শুরু করতে পারেন।",
  misspellings: (count) => `${bnDigits.format(count)}টি ভুল বানান`,
  previous: "আগের ভুল বানান",
  next: "পরের ভুল বানান",
  checking: "যাচাই হচ্ছে…",
  clean: "কোনো ভুল বানান নেই",
  strict: "প্রমিত বানান",
  strictTitle: "বাংলা একাডেমির প্রমিত বানান থেকে আলাদা বানানও দাগ দিন",
  strictHelp: "চালু থাকলে বাংলা একাডেমির প্রমিত বানান থেকে আলাদা বানানেও দাগ পড়ে।",
  stillLoading: "অভিধান এখনো লোড হচ্ছে",
  noMore: "আর কোনো ভুল বানান নেই",
  noneFound: "কোনো ভুল বানান পাওয়া যায়নি",
  nothingToCopy: "কপি করার মতো কিছু নেই",
  copied: "কপি হয়েছে",
  copyFailed: "কপি করা যায়নি। লেখা সিলেক্ট করে নিজে কপি করুন।",
  nothingToSave: "সেভ করার মতো কিছু নেই",
  saved: (name) => `${name} সেভ হয়েছে`,
  cleared: "লেখা মুছে ফেলা হয়েছে",
  opened: (name) => `${name} খোলা হয়েছে`,
  readFailed: "ফাইলটি পড়া যায়নি",
  added: (word) => `${word} আপনার অভিধানে যোগ হয়েছে`,
  addNotSaved: "এই ব্রাউজারে সেভ করা গেল না। পাতা আবার লোড না করা পর্যন্ত শব্দটি ভুল ধরা হবে না।",
  addFailed: "শব্দটি যোগ করা যায়নি",
  draftTooLong: "লেখাটি অনেক বড়, তাই ব্রাউজারে রেখে দেওয়া যাবে না। রাখতে চাইলে সেভ চাপুন।",
  editorLabel: "বাংলা লেখা",
  emptyTitle: "এখানে বাংলা লিখুন বা পেস্ট করুন",
  emptyDetail:
    "ভুল বানানের নিচে লাল ঢেউ-দাগ পড়বে। শব্দটিতে চাপ দিলে সঠিক বানান দেখাবে। আপনার লেখা এই ব্রাউজারেই থাকে, কোথাও পাঠানো হয় না।",
  variantNote: "বাংলা একাডেমির প্রমিত বানান অন্যটি।",
  lookingUp: "পরামর্শ খোঁজা হচ্ছে…",
  noSuggestions: "কোনো পরামর্শ নেই",
  suggestionsFor: (word) => `${word}-এর পরামর্শ`,
  ignore: "এড়িয়ে যান",
  addWord: "অভিধানে যোগ করুন",
  dictionaryCredit: "অভিধান: জেকব টমাসের bn_BD, উইকিপিডিয়া (CC BY-SA 4.0), উইকিডেটা (CC0)",
  license: "GPL-3.0",
  newTab: " (নতুন ট্যাবে খুলবে)",
  defaultFile: "bangla-lekha.txt",
};

export const en: EditorStrings = {
  lang: "en",
  number: (value) => enDigits.format(value),
  skip: "Skip to text",
  name: "Bengali Spell Checker",
  tagline: "বাংলা বানান যাচাই",
  taglineLang: "bn",
  home: "Back to the home page",
  homeHref: "/en/",
  switchLabel: "বাংলা",
  switchHref: "/editor/",
  toolsLabel: "Text",
  open: "Open",
  openTitle: "Open a .txt file",
  save: "Save",
  saveTitle: "Save the text as a .txt file",
  copy: "Copy",
  copyTitle: "Copy all the text",
  clear: "Clear",
  clearTitle: "Clear all the text",
  toLight: "Switch to light theme",
  toDark: "Switch to dark theme",
  loadFailed: "The dictionary could not be loaded.",
  retry: "Try again",
  help: (shortcut) =>
    `Flagged words are underlined. Press ${shortcut} or the context menu key for suggestions, F8 for the next misspelling and Shift+F8 for the previous one.`,
  undo: "Undo",
  words: (count) => `${enDigits.format(count)} ${count === 1 ? "word" : "words"}`,
  loading: "Loading dictionary",
  loadingExtra: ". You can start typing.",
  misspellings: (count) => `${enDigits.format(count)} ${count === 1 ? "misspelling" : "misspellings"}`,
  previous: "Previous misspelling",
  next: "Next misspelling",
  checking: "Checking…",
  clean: "No misspellings",
  strict: "Strict",
  strictTitle: "Also flag spellings that differ from the Bangla Academy standard",
  strictHelp: "Also flags spellings that differ from the Bangla Academy standard.",
  stillLoading: "The dictionary is still loading",
  noMore: "No more misspellings",
  noneFound: "No misspellings found",
  nothingToCopy: "Nothing to copy yet",
  copied: "Copied to clipboard",
  copyFailed: "Could not copy. Select the text and copy it by hand.",
  nothingToSave: "Nothing to save yet",
  saved: (name) => `Saved ${name}`,
  cleared: "Text cleared",
  opened: (name) => `Opened ${name}`,
  readFailed: "Could not read that file",
  added: (word) => `Added ${word} to your dictionary`,
  addNotSaved: "Could not save in this browser. The word will be ignored until you reload.",
  addFailed: "Could not add that word",
  draftTooLong: "This text is too long to keep in the browser. Use Save to keep a copy.",
  editorLabel: "Bengali text",
  emptyTitle: "এখানে বাংলা লিখুন বা পেস্ট করুন",
  emptyDetail:
    "Type or paste Bangla text. Misspelled words get a wavy underline; click or tap one for suggestions. Your text stays in this browser.",
  variantNote: "Bangla Academy prefers another spelling.",
  lookingUp: "Looking up suggestions…",
  noSuggestions: "No suggestions",
  suggestionsFor: (word) => `Suggestions for ${word}`,
  ignore: "Ignore",
  addWord: "Add to dictionary",
  dictionaryCredit: "Dictionary: Jacob Thomas bn_BD, Wikipedia (CC BY-SA 4.0), Wikidata (CC0)",
  license: "GPL-3.0",
  newTab: " (opens in a new tab)",
  defaultFile: "bangla-text.txt",
};

export const editorStrings: Record<Lang, EditorStrings> = { bn, en };
