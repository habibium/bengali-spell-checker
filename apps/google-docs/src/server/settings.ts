import type { Settings, SettingsPatch } from "../shared/protocol.ts";
import { normalize } from "../shared/text.ts";

const WORDS = "words.";
/** A property value holds 9 KB, and a Bengali letter takes 3 bytes in UTF-8. */
const MAX_CHARS = 2700;

const store = () => PropertiesService.getUserProperties();

export function readSettings(): Settings {
  const all = store().getProperties();
  const words: string[] = [];
  for (let part = 0; all[WORDS + part] !== undefined; part++) words.push(...(JSON.parse(all[WORDS + part]) as string[]));
  return { strict: all.strict !== "false", lang: all.lang === "en" ? "en" : "bn", words };
}

export function writeSettings(patch: SettingsPatch): Settings {
  // Two documents can have the sidebar open at once, and both rewrite the word list.
  const lock = LockService.getUserLock();
  lock.waitLock(10_000);
  try {
    if (patch.strict !== undefined) store().setProperty("strict", String(patch.strict));
    if (patch.lang !== undefined) store().setProperty("lang", patch.lang);
    if (patch.addWord !== undefined || patch.removeWord !== undefined) {
      writeWords(editWords(readSettings().words, patch));
    }
    return readSettings();
  } finally {
    lock.releaseLock();
  }
}

export function editWords(words: string[], patch: SettingsPatch): string[] {
  let next = words;
  if (patch.removeWord !== undefined) {
    const gone = normalize(patch.removeWord);
    next = next.filter((word) => normalize(word) !== gone);
  }
  const added = patch.addWord?.trim();
  if (added && !next.some((word) => normalize(word) === normalize(added))) next = [...next, added];
  return next;
}

export function packWords(words: string[]): string[] {
  const parts: string[][] = [];
  let length = Infinity;
  for (const word of words) {
    const size = JSON.stringify(word).length + 1;
    if (length + size > MAX_CHARS) {
      parts.push([]);
      length = 2;
    }
    parts[parts.length - 1].push(word);
    length += size;
  }
  return parts.map((part) => JSON.stringify(part));
}

function writeWords(words: string[]): void {
  const parts = packWords(words);
  store().setProperties(Object.fromEntries(parts.map((part, index) => [WORDS + index, part])));
  for (const key of store().getKeys()) {
    if (key.startsWith(WORDS) && Number(key.slice(WORDS.length)) >= parts.length) store().deleteProperty(key);
  }
}
