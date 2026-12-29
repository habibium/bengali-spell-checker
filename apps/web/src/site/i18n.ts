import type { Lang } from "../editor/strings.ts";

export type { Lang };

export const SITE = "https://bnspell.habibium.com";
export const REPO = "https://github.com/habibium/bengali-spell-checker";
export const API = "https://bnspell-api.habibium.com";
export const RELEASES = `${REPO}/releases/latest/download`;
export const MARKETPLACE = "https://marketplace.visualstudio.com/items?itemName=habibium.bengali-spell-checker-vscode";
export const OPENVSX = "https://open-vsx.org/extension/habibium/bengali-spell-checker-vscode";
export const EXTENSION_ID = "habibium.bengali-spell-checker-vscode";

/** Browser store listings. An empty URL makes the install button download the release zip instead. */
export const BROWSER_STORES = {
  chrome: "https://chromewebstore.google.com/detail/nnpoakadoihmnpnnnomhncmoojahdale",
  edge: "https://microsoftedge.microsoft.com/addons/detail/mhfggockoillndmcnlleeemchpbedgnn",
  firefox: "https://addons.mozilla.org/firefox/addon/bengali-spell-checker/",
} as const;

export type BrowserStore = keyof typeof BROWSER_STORES;

/** Release zips for each browser; Edge installs the Chrome build. */
export const BROWSER_ZIPS: Record<BrowserStore, string> = {
  chrome: `${RELEASES}/bnspell-chrome.zip`,
  edge: `${RELEASES}/bnspell-chrome.zip`,
  firefox: `${RELEASES}/bnspell-firefox.zip`,
};

export const langs: Lang[] = ["en", "bn"];

export const pages = {
  home: "",
  editor: "editor/",
  guide: "guide/",
  vscode: "vscode/",
  extension: "browser-extension/",
  dictionary: "dictionary/",
  cli: "cli/",
  npm: "npm/",
  rust: "rust/",
  api: "http-api/",
  privacy: "privacy/",
} as const;

export type PageKey = keyof typeof pages;

/** Pages about spelling itself, in Bengali only. */
export const articles = {
  spellings: { path: "/bn/shuddho-banan/", icon: "lucide:list-checks", label: "শুদ্ধ বানানের তালিকা", text: "যেসব বানান সবচেয়ে বেশি ভুল হয়।" },
  rules: { path: "/bn/bananer-niyom/", icon: "lucide:book-open", label: "বাংলা বানানের নিয়ম", text: "বাংলা একাডেমির ১০টি নিয়ম, উদাহরণসহ।" },
  ki: { path: "/bn/ki-naki-kee/", icon: "lucide:circle-help", label: "কি নাকি কী", text: "কখন কোনটি লিখবেন।" },
  word: { path: "/bn/ms-word-bangla-spell-check/", icon: "lucide:file-text", label: "MS Word-এ বানান চেক", text: "Word-এর বাংলা লেখা যাচাইয়ের উপায়।" },
} as const;

export type ArticleKey = keyof typeof articles;

/** The home page for people who type Bengali in English letters. */
export const BANGLISH_PATH = "/bangla-banan-check/";

export const devPages: PageKey[] = ["cli", "npm", "rust", "api"];

export function href(lang: Lang, page: PageKey): string {
  return `${lang === "bn" ? "/bn/" : "/"}${pages[page]}`;
}

export function other(lang: Lang): Lang {
  return lang === "bn" ? "en" : "bn";
}

/** getStaticPaths for pages served in both languages: English at root, Bengali under /bn/. */
export function langPaths() {
  return langs.map((lang) => ({ params: { lang: lang === "en" ? undefined : lang }, props: { lang } }));
}

export const ogLocale: Record<Lang, string> = { bn: "bn_BD", en: "en_US" };

export const ui = {
  bn: {
    name: "বাংলা স্পেল চেকার",
    otherName: "Bengali Spell Checker",
    skip: "মূল কনটেন্টে যান",
    home: "হোম পেজ",
    cta: "এডিটর খুলুন",
    switchLabel: "English",
    switchTitle: "Read this page in English",
    nav: "প্রধান নেভিগেশন",
    menu: "মেনু",
    developers: "ডেভেলপার",
    developersHeading: "ডেভেলপারদের জন্য",
    footerUse: "ব্যবহার করুন",
    footerDev: "ডেভেলপারদের জন্য",
    footerAbout: "প্রজেক্ট",
    source: "সোর্স কোড (GitHub)",
    report: "ভুল রিপোর্ট করুন",
    license: "লাইসেন্স: GPL-3.0",
    credit: "অভিধান: জেকব টমাসের bn_BD (GPL-2.0-or-later), উইকিপিডিয়া (CC BY-SA 4.0), Wikidata (CC0)।",
    toLight: "লাইট থিম চালু করুন",
    toDark: "ডার্ক থিম চালু করুন",
    newTab: " (নতুন ট্যাবে খুলবে)",
    copy: "কপি",
    copied: "কপি হয়েছে",
    step: "ধাপ",
    breadcrumb: "নেভিগেশন পথ",
    devNav: "ডেভেলপার ডকুমেন্টেশন",
    /** Shorter labels for the desktop header, which has room for little else. */
    navLabels: { guide: "গাইড", extension: "ব্রাউজার এক্সটেনশন", vscode: "VS Code", dictionary: "অভিধান" },
    labels: {
      home: "হোম",
      editor: "ওয়েব এডিটর",
      guide: "ব্যবহারের গাইড",
      vscode: "VS Code এক্সটেনশন",
      extension: "ব্রাউজার এক্সটেনশন",
      dictionary: "অভিধান ডাউনলোড",
      cli: "CLI (bnspell)",
      npm: "npm প্যাকেজ",
      rust: "Rust ক্রেট",
      api: "HTTP API",
      privacy: "প্রাইভেসি পলিসি",
    } satisfies Record<PageKey, string>,
  },
  en: {
    name: "Bengali Spell Checker",
    otherName: "বাংলা স্পেল চেকার",
    skip: "Skip to content",
    home: "Home",
    cta: "Open editor",
    switchLabel: "বাংলা",
    switchTitle: "এই পেজ বাংলায় পড়ুন",
    nav: "Primary navigation",
    menu: "Menu",
    developers: "Developers",
    developersHeading: "For developers",
    footerUse: "Use it",
    footerDev: "For developers",
    footerAbout: "Project",
    source: "Source code (GitHub)",
    report: "Report a wrong result",
    license: "License: GPL-3.0",
    credit: "Dictionary: Jacob Thomas bn_BD (GPL-2.0-or-later), Wikipedia (CC BY-SA 4.0), Wikidata (CC0).",
    toLight: "Switch to light theme",
    toDark: "Switch to dark theme",
    newTab: " (opens in a new tab)",
    copy: "Copy",
    copied: "Copied",
    step: "Step",
    breadcrumb: "Breadcrumb",
    devNav: "Developer documentation",
    navLabels: { guide: "Guide", extension: "Browser extension", vscode: "VS Code", dictionary: "Dictionary" },
    labels: {
      home: "Home",
      editor: "Web editor",
      guide: "Usage guide",
      vscode: "VS Code extension",
      extension: "Browser extension",
      dictionary: "Dictionary download",
      cli: "CLI (bnspell)",
      npm: "npm package",
      rust: "Rust crates",
      api: "HTTP API",
      privacy: "Privacy policy",
    } satisfies Record<PageKey, string>,
  },
} as const;
