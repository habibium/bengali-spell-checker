import assert from "node:assert/strict";
import { test } from "node:test";
import { createSpellChecker } from "../src/index.ts";

const checker = await createSpellChecker({
  aff: "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 য় .\nREP 1\nREP স শ\n",
  dic: "3\nঢাকা/ক\nবাংলাদেশ\nডা.\n",
});

test("accepts both nukta encodings and affixed forms", () => {
  assert.ok(checker.correct("ঢাকা"));
  assert.ok(checker.correct("ঢাকায়"));
  assert.ok(checker.correct("ঢাকা\u09DF"));
});

test("check reports misspellings with original offsets", () => {
  const text = "ঢাকা\u09DF বাংলাদেস।";
  const [miss, ...rest] = checker.check(text);
  assert.equal(rest.length, 0);
  assert.equal(text.slice(miss.start, miss.end), "বাংলাদেস");
  assert.deepEqual(checker.suggest(miss.word), ["বাংলাদেশ"]);
});

test("added words are accepted until removed", () => {
  assert.ok(!checker.correct("হাবিব"));
  checker.add("হাবিব");
  assert.ok(checker.correct("হাবিব"));
  checker.remove("হাবিব");
  assert.ok(!checker.correct("হাবিব"));
});

test("a dotted abbreviation is not a misspelling", () => {
  assert.ok(checker.correct("ডা."));
  assert.ok(!checker.correct("ডা"));
  const dotted = "ডা. রহমান";
  assert.deepEqual(
    checker.check(dotted).map((m) => dotted.slice(m.start, m.end)),
    ["রহমান"],
  );
  const bare = "ডা রহমান";
  assert.deepEqual(
    checker.check(bare).map((m) => m.word),
    ["ডা", "রহমান"],
  );
  const notAbbreviation = "বাংলাদেস. ঢাকা";
  assert.deepEqual(
    checker.check(notAbbreviation).map((m) => m.word),
    ["বাংলাদেস"],
  );
});

test("a dictionary spellbook cannot parse rejects", async () => {
  await assert.rejects(() => createSpellChecker({ aff: "", dic: "" }), Error);
});

test("frequency ranks the common confusion ahead of the rarer one", async () => {
  const ya = "য\u09BC";
  const ranked = await createSpellChecker({
    aff: "SET UTF-8\nFLAG UTF-8\n",
    dic: `2\nপরীক্ষা${ya}\nপরিখা${ya}\n`,
    freq: "পরীক্ষায়\t5464\nপরিখায়\t52\n",
  });
  assert.deepEqual(ranked.suggest("পরিক্ষায়", 2), ["পরীক্ষায়", "পরিখায়"]);
});
