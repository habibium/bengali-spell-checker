export type Lang = "bn" | "en";

export interface Settings {
  strict: boolean;
  lang: Lang;
  /** Personal dictionary, as the user added each word. */
  words: string[];
}

export interface SettingsPatch {
  strict?: boolean;
  lang?: Lang;
  addWord?: string;
  removeWord?: string;
}

export interface TabInfo {
  id: string;
  title: string;
}

export interface Opening {
  settings: Settings;
  tabs: TabInfo[];
}

export type SectionKind = "body" | "header" | "footer" | "footnotes";

/** One DocumentApp Text element: an unbroken run between images, footnote marks and the like. */
export interface TextNode {
  /** Child indexes from the section down. In `footnotes` the first index picks the footnote. */
  path: number[];
  text: string;
}

export interface Section {
  tab: string;
  kind: SectionKind;
  /** Fingerprint of all text in the section, including text left out of `nodes`. */
  print: string;
  /** Text nodes that contain Bengali. */
  nodes: TextNode[];
}

/** Where a word was at the last scan, with enough around it to prove it is still that word. */
export interface Target {
  tab: string;
  kind: SectionKind;
  print: string;
  path: number[];
  /** UTF-16 offset in the text node. */
  start: number;
  word: string;
  /** The word with its surroundings, cut from the framed node text. See `contextAt`. */
  context: string;
  /** Whether `context` occurred only once in the section at the last scan. */
  unique: boolean;
}

export type Outcome = "done" | "stale";

export interface Replaced {
  outcomes: Outcome[];
  /** Someone edited the document since the scan, so every other position is suspect too. */
  changed: boolean;
  /** New section fingerprints, in the order of `sectionKey`. Empty when `changed`. */
  prints: Record<string, string>;
}
