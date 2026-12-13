import type { Lang } from "./settings.ts";

export const WEBSITE = "https://bnspell.habibium.com";

export interface Strings {
  lang: Lang;
  number: (value: number) => string;
  name: string;
  /** Shown in the popup, under the name. */
  tagline: string;
  site: string;
  siteOff: string;
  strict: string;
  strictHelp: string;
  count: (count: number) => string;
  countNone: string;
  countPending: string;
  notRunning: string;
  runHere: string;
  unsupported: string;
  language: string;
  dictionary: string;
  website: string;
  privacy: string;
  settingsTitle: string;
  dictionaryHelp: string;
  newWord: string;
  add: string;
  removeButton: string;
  remove: (word: string) => string;
  noWords: string;
  disabledSites: string;
  disabledHelp: string;
  noDisabledSites: string;
  turnOnButton: string;
  turnOn: (site: string) => string;
  lookingUp: string;
  noSuggestions: string;
  suggestionsFor: (word: string) => string;
  variantNote: string;
  ignore: string;
  addWord: string;
  replaceFailed: string;
  engineFailed: string;
  close: string;
}

const bnDigits = new Intl.NumberFormat("bn-BD");
const enDigits = new Intl.NumberFormat("en");

export const bn: Strings = {
  lang: "bn",
  number: (value) => bnDigits.format(value),
  name: "বাংলা বানান যাচাই",
  tagline: "সব ওয়েবসাইটে, পুরোপুরি অফলাইনে",
  site: "এই সাইটে বানান যাচাই",
  siteOff: "এই সাইটে বন্ধ আছে",
  strict: "স্ট্রিক্ট মোড",
  strictHelp: "চালু থাকলে বাংলা একাডেমির প্রমিত বানান থেকে আলাদা বানানেও দাগ পড়ে।",
  count: (count) => `এই পেজে ${bnDigits.format(count)}টি ভুল বানান`,
  countNone: "এই পেজে কোনো ভুল বানান নেই",
  countPending: "কোনো বক্সে বাংলা লিখলে এখানে ভুলের সংখ্যা দেখাবে",
  notRunning: "এই ট্যাবে এক্সটেনশন এখনো চালু হয়নি।",
  runHere: "এই ট্যাবে চালু করুন",
  unsupported: "ব্রাউজারের নিজস্ব পেজে এক্সটেনশন কাজ করে না।",
  language: "ভাষা",
  dictionary: "আমার অভিধান",
  website: "ওয়েবসাইট",
  privacy: "আপনার লেখা এই ডিভাইসেই থাকে, কোথাও পাঠানো হয় না।",
  settingsTitle: "সেটিংস",
  dictionaryHelp: "এই তালিকার শব্দগুলোকে আর ভুল ধরা হবে না।",
  newWord: "নতুন শব্দ",
  add: "যোগ করুন",
  removeButton: "মুছুন",
  remove: (word) => `${word} মুছে ফেলুন`,
  noWords: "এখনো কোনো শব্দ যোগ করা হয়নি।",
  disabledSites: "যেসব সাইটে বন্ধ",
  disabledHelp: "এই সাইটগুলোতে বানান যাচাই হয় না।",
  noDisabledSites: "সব সাইটে চালু আছে।",
  turnOnButton: "চালু করুন",
  turnOn: (site) => `${site} সাইটে চালু করুন`,
  lookingUp: "সাজেশন খোঁজা হচ্ছে…",
  noSuggestions: "কোনো সাজেশন নেই",
  suggestionsFor: (word) => `${word}-এর সাজেশন`,
  variantNote: "বাংলা একাডেমির প্রমিত বানান অন্যটি।",
  ignore: "এড়িয়ে যান",
  addWord: "অভিধানে যোগ করুন",
  replaceFailed: "এই এডিটরে শব্দটি বদলানো গেল না।",
  engineFailed: "বানান যাচাই এখন কাজ করছে না।",
  close: "বন্ধ করুন",
};

export const en: Strings = {
  lang: "en",
  number: (value) => enDigits.format(value),
  name: "Bengali Spell Checker",
  tagline: "On every website, fully offline",
  site: "Check spelling on this site",
  siteOff: "Off on this site",
  strict: "Strict mode",
  strictHelp: "Also flags spellings that differ from the Bangla Academy standard.",
  count: (count) => `${enDigits.format(count)} ${count === 1 ? "misspelling" : "misspellings"} on this page`,
  countNone: "No misspellings on this page",
  countPending: "Type Bengali in any box to see a count here",
  notRunning: "The extension is not running in this tab yet.",
  runHere: "Run in this tab",
  unsupported: "Extensions cannot run on the browser's own pages.",
  language: "Language",
  dictionary: "My dictionary",
  website: "Website",
  privacy: "Your text stays on this device and is never sent anywhere.",
  settingsTitle: "Settings",
  dictionaryHelp: "Words in this list are never flagged.",
  newWord: "New word",
  add: "Add",
  removeButton: "Remove",
  remove: (word) => `Remove ${word}`,
  noWords: "You have not added any words yet.",
  disabledSites: "Sites where it is off",
  disabledHelp: "Spelling is not checked on these sites.",
  noDisabledSites: "On for every site.",
  turnOnButton: "Turn on",
  turnOn: (site) => `Turn on for ${site}`,
  lookingUp: "Looking up suggestions…",
  noSuggestions: "No suggestions",
  suggestionsFor: (word) => `Suggestions for ${word}`,
  variantNote: "Bangla Academy prefers another spelling.",
  ignore: "Ignore",
  addWord: "Add to dictionary",
  replaceFailed: "This editor did not accept the change.",
  engineFailed: "The spell checker is not working right now.",
  close: "Close",
};

export const STRINGS: Record<Lang, Strings> = { bn, en };
