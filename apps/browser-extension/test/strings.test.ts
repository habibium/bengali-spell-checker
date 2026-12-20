import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadSpellChecker } from "../../../packages/bengali-spell-checker/src/node.ts";
import { bn, en } from "../src/shared/i18n.ts";

const root = new URL("../", import.meta.url);
const SAMPLE = { number: 3, word: "শব্দ", site: "example.com" };

function uiStrings(): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(bn)) {
    if (key === "number") continue;
    if (typeof value === "string") out.push(value);
    else if (typeof value === "function") {
      const arg = key === "count" ? SAMPLE.number : key === "turnOn" ? SAMPLE.site : SAMPLE.word;
      out.push((value as (arg: unknown) => string)(arg));
    }
  }
  const locale = JSON.parse(readFileSync(new URL("public/_locales/bn/messages.json", root), "utf8")) as Record<string, { message: string }>;
  out.push(...Object.values(locale).map((entry) => entry.message));
  for (const page of ["src/popup/popup.html", "src/options/options.html"]) {
    out.push(...(readFileSync(new URL(page, root), "utf8").match(/[ঀ-৿][ঀ-৿\s]*/g) ?? []));
  }
  return out;
}

/** Store listing text and screenshot captions, which reviewers and users read as much as the UI. */
function storeStrings(): string[] {
  const captions = JSON.parse(readFileSync(new URL("store/captions.json", root), "utf8")) as { bn: Record<string, { title: string; text: string }> };
  const out = Object.values(captions.bn).flatMap((caption) => [caption.title, caption.text]);
  for (const file of ["store/listing.bn.md", "store/listing.en.md"]) {
    out.push(...(readFileSync(new URL(file, root), "utf8").match(/[ঀ-৿][ঀ-৿\s]*/g) ?? []));
  }
  return out;
}

test("every Bengali UI string passes the project's own spell checker", async () => {
  const checker = await loadSpellChecker();
  const flagged = uiStrings().flatMap((text) => checker.check(text).map((miss) => `${miss.word} in "${text}"`));
  assert.deepEqual(flagged, []);
});

test("every Bengali word in the store listing passes the spell checker", async () => {
  // The listing quotes জানুয়ারী as the variant strict mode flags.
  const checker = await loadSpellChecker({ strict: false });
  const flagged = storeStrings().flatMap((text) => checker.check(text).map((miss) => `${miss.word} in "${text.trim()}"`));
  assert.deepEqual(flagged, []);
});

test("English and Bengali strings cover the same keys", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(bn).sort());
});
