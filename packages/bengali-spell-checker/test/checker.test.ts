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

test("check keeps the offset after a folded nukta", () => {
  const text = "জ\u09BC বাংলাদেস";
  const miss = checker.check(text).find((token) => token.word === "বাংলাদেস");
  assert.ok(miss);
  assert.equal(text.slice(miss.start, miss.end), "বাংলাদেস");
  assert.ok(text.slice(0, miss.start).includes("\u09BC"));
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

test("strict mode flags a variant and suggests the academy form", async () => {
  const strictChecker = await createSpellChecker({
    aff: "SET UTF-8\nFLAG UTF-8\n",
    dic: "2\nকলকাতা\nক্যালকাটা\n",
    variants: "ক্যালকাটা\tকলকাতা\n",
  });
  assert.equal(strictChecker.correct("ক্যালকাটা"), false);
  strictChecker.setStrict(false);
  assert.equal(strictChecker.correct("ক্যালকাটা"), true);
  strictChecker.setStrict(true);
  assert.equal(strictChecker.correct("ক্যালকাটা"), false);
  assert.equal(strictChecker.suggest("ক্যালকাটা", 4)[0], "কলকাতা");
  assert.deepEqual(
    strictChecker.check("ক্যালকাটা").map((miss) => miss.word),
    ["ক্যালকাটা"],
  );
  strictChecker.setStrict(false);
  assert.equal(strictChecker.correct("ক্যালকাটা"), true);
});

test("createSpellChecker can start outside strict mode", async () => {
  const relaxed = await createSpellChecker(
    {
      aff: "SET UTF-8\nFLAG UTF-8\n",
      dic: "2\nকলকাতা\nক্যালকাটা\n",
      variants: "ক্যালকাটা\tকলকাতা\n",
    },
    { strict: false },
  );
  assert.equal(relaxed.correct("ক্যালকাটা"), true);
});

test("removals forbid the exact surface and keep an affixed form", async () => {
  const removed = await createSpellChecker({
    aff: "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 য় .\n",
    dic: "1\nঢাকা/ক\n",
    removals: "# gone\nঢাকা\n",
  });
  assert.equal(removed.correct("ঢাকা"), false);
  assert.equal(removed.correct("ঢাকায়"), true);
});

test("a productive compound is accepted and a misspelled side is not", async () => {
  const compounded = await createSpellChecker({
    aff: "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 ে .\n",
    dic: "4\nহুমকি\nমূলক\nবাজার/ক\nক\n",
    compounds: "# heads\nমূলক/noun\nবাজার\n",
  });
  assert.equal(compounded.correct("হুমকিমূলক"), true);
  assert.deepEqual(compounded.suggest("হুমকিমূলক"), []);
  assert.equal(compounded.correct("হুমকীমূলক"), false);
  assert.equal(compounded.correct("হুমকিমুলক"), false);
  assert.equal(compounded.correct("হুমকিবাজারে"), true);
  assert.equal(compounded.correct("কমূলক"), false);
});

test("strict mode flags a variant on the left of a compound", async () => {
  const compounded = await createSpellChecker({
    aff: "SET UTF-8\nFLAG UTF-8\n",
    dic: "4\nহুমকি\nমূলক\nক্যালকাটা\nকলকাতা\n",
    compounds: "মূলক\n",
    variants: "ক্যালকাটা\tকলকাতা\n",
  }, { strict: false });
  assert.equal(compounded.correct("ক্যালকাটামূলক"), true);
  compounded.setStrict(true);
  assert.equal(compounded.correct("ক্যালকাটামূলক"), false);
  assert.equal(compounded.correct("কলকাতামূলক"), true);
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
