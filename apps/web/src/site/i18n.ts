import type { Lang } from "../editor/strings.ts";

export type { Lang };

export const SITE = "https://bnspell.habibium.com";
export const REPO = "https://github.com/habibium/bengali-spell-checker";
export const API = "https://bnspell-api.habibium.com";
export const RELEASES = `${REPO}/releases/latest/download`;
export const langs: Lang[] = ["bn", "en"];

export const pages = {
  home: "",
  editor: "editor/",
  guide: "guide/",
  vscode: "vscode/",
  cli: "cli/",
  npm: "npm/",
  rust: "rust/",
  api: "http-api/",
  dictionary: "dictionary/",
} as const;

export type PageKey = keyof typeof pages;

export function href(lang: Lang, page: PageKey): string {
  return `${lang === "bn" ? "/" : "/en/"}${pages[page]}`;
}

export function other(lang: Lang): Lang {
  return lang === "bn" ? "en" : "bn";
}

/** getStaticPaths for a page that exists in both languages: Bengali at the root, English under /en/. */
export function langPaths() {
  return langs.map((lang) => ({ params: { lang: lang === "bn" ? undefined : lang }, props: { lang } }));
}

export const ogLocale: Record<Lang, string> = { bn: "bn_BD", en: "en_US" };

export const ui = {
  bn: {
    name: "বাংলা বানান যাচাই",
    otherName: "Bengali Spell Checker",
    skip: "মূল লেখায় যান",
    home: "মূল পাতা",
    cta: "এডিটর খুলুন",
    switchLabel: "English",
    switchTitle: "Read this page in English",
    nav: "সাইটের পাতা",
    footerUse: "ব্যবহার করুন",
    footerDev: "ডেভেলপারদের জন্য",
    footerAbout: "প্রকল্প",
    source: "সোর্স কোড (GitHub)",
    report: "ভুল জানান",
    license: "লাইসেন্স: GPL-3.0",
    credit: "অভিধান: জেকব টমাসের bn_BD (GPL-2.0-or-later), উইকিপিডিয়া (CC BY-SA 4.0), উইকিডেটা (CC0)।",
    toLight: "লাইট থিম",
    toDark: "ডার্ক থিম",
    newTab: " (নতুন ট্যাবে খুলবে)",
    copy: "কপি",
    copied: "কপি হয়েছে",
    step: "ধাপ",
    labels: {
      home: "মূল পাতা",
      editor: "এডিটর",
      guide: "এডিটর ব্যবহারের নিয়ম",
      vscode: "VS Code এক্সটেনশন",
      cli: "কমান্ড লাইন (bnspell)",
      npm: "npm প্যাকেজ",
      rust: "Rust ক্রেট",
      api: "HTTP API",
      dictionary: "অভিধান ডাউনলোড",
    } satisfies Record<PageKey, string>,
  },
  en: {
    name: "Bengali Spell Checker",
    otherName: "বাংলা বানান যাচাই",
    skip: "Skip to content",
    home: "Home",
    cta: "Open the editor",
    switchLabel: "বাংলা",
    switchTitle: "এই পাতা বাংলায় পড়ুন",
    nav: "Site pages",
    footerUse: "Use it",
    footerDev: "For developers",
    footerAbout: "Project",
    source: "Source code (GitHub)",
    report: "Report a wrong result",
    license: "License: GPL-3.0",
    credit: "Dictionary: Jacob Thomas bn_BD (GPL-2.0-or-later), Wikipedia (CC BY-SA 4.0), Wikidata (CC0).",
    toLight: "Light theme",
    toDark: "Dark theme",
    newTab: " (opens in a new tab)",
    copy: "Copy",
    copied: "Copied",
    step: "Step",
    labels: {
      home: "Home",
      editor: "Editor",
      guide: "How to use the editor",
      vscode: "VS Code extension",
      cli: "Command line (bnspell)",
      npm: "npm package",
      rust: "Rust crates",
      api: "HTTP API",
      dictionary: "Dictionary download",
    } satisfies Record<PageKey, string>,
  },
} as const;
