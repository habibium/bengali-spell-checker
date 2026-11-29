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
