import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenize } from "../src/tokenize.ts";

test("splits on punctuation and keeps UTF-16 offsets", () => {
  const text = "আমি ভাত খাই। Hello, তুমি?";
  assert.deepEqual(
    tokenize(text).map((t) => [t.word, text.slice(t.start, t.end)]),
    [["আমি", "আমি"], ["ভাত", "ভাত"], ["খাই", "খাই"], ["তুমি", "তুমি"]],
  );
});

test("keeps joiners inside words and skips numbers", () => {
  const text = "র\u200D্যাব ১০টি 5টা ২০২৬ সাল";
  assert.deepEqual(tokenize(text).map((t) => t.word), ["র\u200D্যাব", "সাল"]);
});

test("signs U+09F2–U+09FE split words and offsets stay UTF-16", () => {
  // The leading surrogate pair makes a code-point index differ from the UTF-16 index.
  const text = "\uD83D\uDE00হয়\u09F7সে\u09F2ক\u09FEগ\u09F0\u09F1\u09FF";
  const tokens = tokenize(text);
  assert.deepEqual(tokens.map((t) => t.word), ["হয়", "সে", "ক", "গ\u09F0\u09F1\u09FF"]);
  assert.equal(tokens[0].start, 2);
  for (const token of tokens) {
    assert.equal(text.slice(token.start, token.end), token.word);
    assert.equal(token.end - token.start, token.word.length);
  }
});
