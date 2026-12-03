import assert from "node:assert/strict";
import { test } from "node:test";
import { createSpellChecker } from "../src/index.ts";
import { normalize } from "../src/normalize.ts";
import { tokenize } from "../src/tokenize.ts";
import { normalize as wasmNormalize, tokenize as wasmTokenize } from "../wasm/bengali_spell_checker_wasm.js";

// ZWJ, decomposed nukta, U+09F7, digits, and a non-BMP scalar before a word.
const texts = [
  "\u09B0\u200D\u09CD\u09AF\u09BE\u09AC",
  "\u09A2\u09BE\u0995\u09BE\u09AF\u09BC",
  "\u09A2\u09BE\u0995\u09BE\u09DF",
  "\u09AC\u09BE\u09DC\u09BF",
  "\u09B9\u09DF\u09F7\u09B8\u09C7\u09F2\u0995\u09FE\u0997\u09F0\u09F1\u09FF",
  "\u09E7\u09E6\u099F\u09BF 5\u099F\u09BE \u09E8\u09E6\u09E8\u09EC \u09B8\u09BE\u09B2",
  "\u{1F600}\u09B9\u09DF",
  "\u0995\u09BE\u200D\u099C\u200C\u200B\uFEFF",
  "\u0986\u09B2\u09CD\u09B2\u09BE\u09B9\u09CD\u200C",
  "\u{1F600}\u09B0\u200D\u09CD\u09AF\u09BE\u09AC \u09A2\u09BE\u0995\u09BE\u09AF\u09BC \u09B9\u09DF\u09F7\u09B8\u09C7 \u09E7\u09E6\u099F\u09BF",
  "\u09B8\u09BF\u09B0\u09BF\u099C\u09BC",
  "\u09AE\u09A7\u09CD\u09AF\u09BC\u09C7",
  "\u09AD\u09AC\u09BF\u09B7\u09CD\u09AF\u09A4\u09CD",
  "\u09A4\u09CD\u200D",
  "\u09A4\u09CD",
  "\u09A4\u09CD\u09A4",
  "\u0989\u09A4\u09CD\u09B8",
];

test("typescript and wasm normalize and tokenize agree", async () => {
  await createSpellChecker({ aff: "SET UTF-8\n", dic: "1\n\u0995\n" });
  for (const text of texts) {
    assert.equal(wasmNormalize(text), normalize(text), `normalize ${JSON.stringify(text)}`);
    assert.deepEqual(wasmTokenize(text), tokenize(text), `tokenize ${JSON.stringify(text)}`);
  }
});
