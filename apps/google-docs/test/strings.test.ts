import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadSpellChecker } from "../../../packages/bengali-spell-checker/src/node.ts";
import { STRINGS, type Strings } from "../src/client/i18n.ts";
import type { Lang } from "../src/shared/protocol.ts";

// Not a static import: the extension's types need @types/chrome, which this app has no use for.
const { STRINGS: EXTENSION } = (await import(new URL("../../browser-extension/src/shared/i18n.ts", import.meta.url).href)) as {
  STRINGS: Record<Lang, Record<string, unknown>>;
};

const SHARED = [
  "strict", "strictHelp", "language", "dictionary", "settingsTitle", "newWord", "add", "removeButton", "remove", "noWords",
  "lookingUp", "noSuggestions", "suggestionsFor", "variantNote", "ignore", "addWord", "engineFailed",
] as const;

const textOf = (value: unknown): string[] => {
  if (typeof value === "function") return [String(value(3, 3, 3)), String(value("শব্দ", "শব্দ"))];
  if (typeof value === "object" && value) return Object.values(value).flatMap(textOf);
  return [String(value)];
};

test("shared terms match the browser extension", () => {
  for (const lang of ["bn", "en"] as const) {
    for (const key of SHARED) assert.deepEqual(textOf(STRINGS[lang][key]), textOf(EXTENSION[lang][key]), `${lang}.${key}`);
  }
});

test("English and Bengali cover the same keys, and the page uses only known ones", () => {
  assert.deepEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.bn).sort());
  const page = readFileSync(new URL("../src/client/sidebar.html", import.meta.url), "utf8");
  for (const [, key] of page.matchAll(/data-text="(\w+)"/g)) assert.equal(typeof STRINGS.bn[key as keyof Strings], "string", key);
});

test("every Bengali string passes the project's own spell checker", async () => {
  const checker = await loadSpellChecker();
  const menu = readFileSync(new URL("../src/server/index.ts", import.meta.url), "utf8").match(/[ঀ-৿][ঀ-৿\s]*/g) ?? [];
  const flagged = [...textOf(STRINGS.bn), ...menu].flatMap((text) => checker.check(text).map(({ word }) => `${word} in "${text}"`));
  assert.deepEqual(flagged, []);
});
