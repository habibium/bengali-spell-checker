import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSpellChecker } from "bengali-spell-checker/node";
import { spellingGroups } from "./spellings.ts";

test("the engine accepts every right spelling on the page and flags every wrong one", async () => {
  const checker = await loadSpellChecker();
  checker.setStrict(true);
  const words = spellingGroups.flatMap((group) => group.words);
  assert.deepEqual(words.filter(([, right]) => !right || checker.check(right).length > 0), []);
  assert.deepEqual(words.filter(([wrong]) => checker.check(wrong).length === 0), []);
});

test("no word is listed twice", () => {
  const words = spellingGroups.flatMap((group) => group.words.map(([wrong]) => wrong));
  assert.deepEqual(words.filter((word, index) => words.indexOf(word) !== index), []);
});
