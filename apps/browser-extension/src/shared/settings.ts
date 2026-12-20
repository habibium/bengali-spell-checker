import { normalize } from "./text.ts";

export type Lang = "bn" | "en";

export interface Settings {
  strict: boolean;
  lang: Lang;
  /** Personal dictionary, as the user added each word. */
  words: string[];
  /** Hostnames where checking is switched off. */
  disabled: string[];
}

export const DEFAULTS: Settings = { strict: true, lang: "bn", words: [], disabled: [] };

const KEYS = Object.keys(DEFAULTS) as (keyof Settings)[];

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "") : [];
}

export function parseSettings(raw: Record<string, unknown>): Settings {
  return {
    strict: typeof raw.strict === "boolean" ? raw.strict : DEFAULTS.strict,
    lang: raw.lang === "en" ? "en" : "bn",
    words: strings(raw.words),
    disabled: strings(raw.disabled),
  };
}

export async function readSettings(): Promise<Settings> {
  return parseSettings(await chrome.storage.local.get(KEYS));
}

export function writeSettings(patch: Partial<Settings>): Promise<void> {
  return chrome.storage.local.set(patch);
}

/** The settings keys a `storage.onChanged` batch touched, with their new values. */
export function changedSettings(
  changes: Record<string, chrome.storage.StorageChange>,
  area: string,
): Partial<Settings> | null {
  if (area !== "local") return null;
  const raw: Record<string, unknown> = {};
  let any = false;
  for (const key of KEYS) {
    if (key in changes) {
      raw[key] = changes[key]?.newValue;
      any = true;
    }
  }
  if (!any) return null;
  const parsed = parseSettings(raw);
  const out: Partial<Settings> = {};
  for (const key of KEYS) if (key in raw) Object.assign(out, { [key]: parsed[key] });
  return out;
}

export function addWord(words: string[], word: string): string[] {
  const key = normalize(word.trim());
  if (!key || words.some((item) => normalize(item) === key)) return words;
  return [...words, word.trim()];
}

export function removeWord(words: string[], word: string): string[] {
  const key = normalize(word);
  return words.filter((item) => normalize(item) !== key);
}

/** The per-site switch keys on hostname, so it covers every page and frame of that site. */
export function siteKey(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:" && parsed.protocol !== "file:") return null;
    return parsed.protocol === "file:" ? "file://" : parsed.hostname;
  } catch {
    return null;
  }
}
