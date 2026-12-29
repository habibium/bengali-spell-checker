export type Lang = "bn" | "en";
/** How a browser installs the app: from our button, or by hand from one of its menus. */
export type InstallWay = "button" | "ios" | "mac" | "menu";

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
  pick: string;
  suggestionsFor: (word: string) => string;
  ignore: string;
  addWord: string;
  dictionaryCredit: string;
  license: string;
  newTab: string;
  defaultFile: string;
  about: string;
  worksOffline: string;
  installTitle: string;
  installHow: Record<InstallWay, string>;
  install: string;
  installLater: string;
  installGotIt: string;
}

const bnDigits = new Intl.NumberFormat("bn-BD", { useGrouping: true });
const enDigits = new Intl.NumberFormat("en", { useGrouping: true });

export const bn: EditorStrings = {
  lang: "bn",
  number: (value) => bnDigits.format(value),
  skip: "এডিটরে যান",
  name: "বাংলা স্পেল চেকার",
  tagline: "Bengali Spell Checker",
  taglineLang: "en",
  home: "হোম পেজে ফিরুন",
  homeHref: "/bn/",
  switchLabel: "English",
  switchHref: "/editor/",
  toolsLabel: "এডিটর টুল",
  open: "খুলুন",
  openTitle: "ডিভাইস থেকে .txt ফাইল খুলুন",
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
    `ভুল বানানের নিচে লাল দাগ থাকে। সাজেশন দেখতে ${shortcut} বা কনটেক্সট মেনু কী চাপুন। পরের ভুলে যেতে F8, আগের ভুলে যেতে Shift+F8 চাপুন।`,
  undo: "ফিরিয়ে আনুন",
  words: (count) => `${bnDigits.format(count)}টি শব্দ`,
  loading: "অভিধান লোড হচ্ছে",
  loadingExtra: "। আপনি এখনই লেখা শুরু করতে পারেন।",
  misspellings: (count) => `${bnDigits.format(count)}টি ভুল বানান`,
  previous: "আগের ভুল বানান",
  next: "পরের ভুল বানান",
  checking: "চেক হচ্ছে…",
  clean: "কোনো ভুল বানান নেই",
  strict: "স্ট্রিক্ট মোড",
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
  addNotSaved: "এই ব্রাউজারে সেভ করা যায়নি। পেজ আবার লোড না করা পর্যন্ত শব্দটি ভুল ধরা হবে না।",
  addFailed: "শব্দটি যোগ করা যায়নি",
  draftTooLong: "লেখাটি অনেক বড়, তাই ব্রাউজারে সেভ থাকবে না। রাখতে চাইলে সেভ বাটনে ক্লিক করুন।",
  editorLabel: "বাংলা লেখা",
  emptyTitle: "এখানে বাংলা লিখুন বা পেস্ট করুন",
  emptyDetail:
    "ভুল বানানের নিচে লাল ঢেউ-দাগ পড়বে। শব্দটিতে ক্লিক করলেই সঠিক বানান দেখাবে। আপনার লেখা আপনার ব্রাউজারেই থাকে, কোথাও পাঠানো হয় না।",
  variantNote: "বাংলা একাডেমির প্রমিত বানান অন্যটি।",
  lookingUp: "সাজেশন খোঁজা হচ্ছে…",
  noSuggestions: "কোনো সাজেশন নেই",
  pick: "ঠিক বানানটিতে চাপুন",
  suggestionsFor: (word) => `${word}-এর সাজেশন`,
  ignore: "এড়িয়ে যান",
  addWord: "অভিধানে যোগ করুন",
  dictionaryCredit: "অভিধান: জেকব টমাসের bn_BD, উইকিপিডিয়া (CC BY-SA 4.0), Wikidata (CC0)",
  license: "GPL-3.0",
  newTab: " (নতুন ট্যাবে খুলবে)",
  defaultFile: "bangla-lekha.txt",
  about: "ব্যবহারের নিয়ম",
  worksOffline: "এডিটর এখন ইন্টারনেট ছাড়াও চলবে।",
  installTitle: "অ্যাপ হিসেবে ইনস্টল করুন",
  installHow: {
    button: "সহজে খুলতে অ্যাপ হিসেবে ইনস্টল করে রাখুন।",
    ios: "অ্যাপ হিসেবে রাখতে শেয়ার বাটনে চাপুন, তারপর «Add to Home Screen» বেছে নিন।",
    mac: "অ্যাপ হিসেবে রাখতে Safari-র File মেনু থেকে «Add to Dock» বেছে নিন।",
    menu: "অ্যাপ হিসেবে রাখতে ব্রাউজারের মেনু থেকে হোম স্ক্রিনে যোগ করুন।",
  },
  install: "ইনস্টল করুন",
  installLater: "এখন না",
  installGotIt: "ঠিক আছে",
};

export const en: EditorStrings = {
  lang: "en",
  number: (value) => enDigits.format(value),
  skip: "Skip to text",
  name: "Bengali Spell Checker",
  tagline: "বাংলা স্পেল চেকার",
  taglineLang: "bn",
  home: "Back to home",
  homeHref: "/",
  switchLabel: "বাংলা",
  switchHref: "/bn/editor/",
  toolsLabel: "Editor actions",
  open: "Open",
  openTitle: "Open a .txt file",
  save: "Save",
  saveTitle: "Save the text as a .txt file",
  copy: "Copy",
  copyTitle: "Copy all text",
  clear: "Clear",
  clearTitle: "Clear all text",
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
  copyFailed: "Could not copy. Select the text and copy it manually.",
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
    "Type or paste Bangla text. Misspelled words get a red wavy underline. Click or tap one for suggestions. Your text never leaves this browser.",
  variantNote: "Bangla Academy prefers another spelling.",
  lookingUp: "Looking up suggestions…",
  noSuggestions: "No suggestions",
  pick: "Tap the right spelling",
  suggestionsFor: (word) => `Suggestions for ${word}`,
  ignore: "Ignore",
  addWord: "Add to dictionary",
  dictionaryCredit: "Dictionary: Jacob Thomas bn_BD, Wikipedia (CC BY-SA 4.0), Wikidata (CC0)",
  license: "GPL-3.0",
  newTab: " (opens in a new tab)",
  defaultFile: "bangla-text.txt",
  about: "How to use",
  worksOffline: "The editor now works without internet.",
  installTitle: "Install as an app",
  installHow: {
    button: "Install it as an app to open it quickly.",
    ios: "To keep it as an app, tap the Share button, then Add to Home Screen.",
    mac: "To keep it as an app, open Safari's File menu and choose Add to Dock.",
    menu: "To keep it as an app, open the browser menu and add it to your home screen.",
  },
  install: "Install",
  installLater: "Not now",
  installGotIt: "Got it",
};

export const editorStrings: Record<Lang, EditorStrings> = { bn, en };
