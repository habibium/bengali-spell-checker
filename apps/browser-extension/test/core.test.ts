import assert from "node:assert/strict";
import { test } from "node:test";
import { diff } from "../src/content/diff.ts";
import { Marks } from "../src/content/marks.ts";
import { addWord, changedSettings, parseSettings, removeWord, siteKey } from "../src/shared/settings.ts";
import type { Flag } from "../src/shared/protocol.ts";

const flag = (from: number, to: number, word = "x"): Flag => ({ from, to, word, kind: "error" });

test("diff finds a typed character from the caret hint", () => {
  assert.deepEqual(diff("abc def", "abc Xdef", 5), { from: 4, to: 4, inserted: 1 });
});

test("diff finds a deletion from the caret hint", () => {
  assert.deepEqual(diff("abc def", "abc ef", 4), { from: 4, to: 5, inserted: 0 });
});

test("diff falls back to a scan when the hint is wrong", () => {
  assert.deepEqual(diff("hello world", "hello brave world", 0), { from: 6, to: 6, inserted: 6 });
  assert.deepEqual(diff("same", "same"), null);
});

test("diff scans megabyte strings by block", () => {
  const base = "ক".repeat(1_000_000);
  const changed = `${base.slice(0, 700_001)}খ${base.slice(700_002)}`;
  assert.deepEqual(diff(base, changed), { from: 700_001, to: 700_002, inserted: 1 });
});

test("marks shift past an edit and drop the word it touches", () => {
  const marks = new Marks();
  marks.replace({ from: 0, to: 100 }, [flag(0, 3), flag(10, 15), flag(20, 25)]);
  marks.map({ from: 15, to: 15, inserted: 2 });
  assert.deepEqual(
    marks.all().map((item) => [item.from, item.to]),
    [
      [0, 3],
      [22, 27],
    ],
  );
});

test("marks replace only inside the checked range", () => {
  const marks = new Marks();
  marks.replace({ from: 0, to: 100 }, [flag(0, 3), flag(50, 55), flag(90, 95)]);
  marks.replace({ from: 40, to: 60 }, [flag(42, 44)]);
  assert.deepEqual(
    marks.all().map((item) => item.from),
    [0, 42, 90],
  );
  assert.equal(marks.at(44)?.from, 42);
  assert.equal(marks.at(45), null);
  assert.deepEqual(
    marks.between(40, 91).map((item) => item.from),
    [42, 90],
  );
});

test("personal dictionary dedupes by normalized form", () => {
  const words = addWord([], "বাংলাদেস");
  assert.equal(addWord(words, " বাংলাদেস "), words);
  assert.deepEqual(removeWord(words, "বাংলাদেস"), []);
});

test("site keys", () => {
  assert.equal(siteKey("https://www.facebook.com/messages"), "www.facebook.com");
  assert.equal(siteKey("file:///home/a.html"), "file://");
  assert.equal(siteKey("chrome://extensions"), null);
  assert.equal(siteKey(undefined), null);
});

test("settings parse defensively and report only changed keys", () => {
  assert.deepEqual(parseSettings({ strict: "yes", lang: "fr", words: ["a", 3, " "] }), {
    strict: true,
    lang: "bn",
    words: ["a"],
    disabled: [],
  });
  assert.equal(parseSettings({}).strict, true);
  assert.equal(parseSettings({ strict: false }).strict, false);
  assert.deepEqual(changedSettings({ strict: { newValue: false } }, "local"), { strict: false });
  assert.deepEqual(changedSettings({ strict: {} }, "local"), { strict: true });
  assert.deepEqual(changedSettings({ strict: { newValue: true } }, "local"), { strict: true });
  assert.equal(changedSettings({ strict: { newValue: true } }, "session"), null);
  assert.equal(changedSettings({ other: { newValue: 1 } }, "local"), null);
});
