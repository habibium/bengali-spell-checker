import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createSpellChecker } from "../src/index.ts";
import { buildDictionary, rewriteCondition } from "../scripts/dictionary.ts";

const YA = "য";
const NUKTA = "়";
const YYA_PRECOMPOSED = "\u09DF";
const ZWNJ = "\u200C";

test("plain conditions pass through", () => {
  assert.deepEqual(rewriteCondition("."), ["."]);
  assert.deepEqual(rewriteCondition("[^ািী]"), ["[^ািী]"]);
});

test("a precomposed letter outside a class becomes two positions", () => {
  assert.deepEqual(rewriteCondition(YYA_PRECOMPOSED), [YA + NUKTA]);
});

test("a positive class with a precomposed letter splits into alternatives", () => {
  assert.deepEqual(rewriteCondition(`[ই${YYA_PRECOMPOSED}া]`), ["[ইা]", YA + NUKTA]);
});

test("a negated class excludes the letter without excluding other nukta letters", () => {
  assert.deepEqual(rewriteCondition(`[^${YYA_PRECOMPOSED}]া`), [`[^${NUKTA}]া`, `[^${YA}]${NUKTA}া`]);
});

test("ZWNJ is dropped from conditions", () => {
  assert.deepEqual(rewriteCondition(`[^্${ZWNJ}া]`), ["[^্া]"]);
  assert.deepEqual(rewriteCondition(`[্${ZWNJ}]`), ["্"]);
});

const AFF = [
  "SET UTF-8",
  "# Copyright 2018 Someone",
  "SFX j Y 1",
  "SFX j 0 টি .",
  "PFX j Y 1",
  "PFX j 0 অ .",
  "SFX k Y 1",
  "SFX k 0 কে .",
  "SFX k Y 1",
  "SFX k 0 রা .",
  "REP 2",
  `REP ${YYA_PRECOMPOSED} ${YA}${NUKTA}`,
  "REP শ স",
  "MAP 1",
  `MAP ${YYA_PRECOMPOSED}(${YA}${NUKTA})`,
].join("\n");

test("buildDictionary normalizes, merges and cleans entries", () => {
  const dic = ["5", `পা${YYA_PRECOMPOSED}/k`, `পা${YA}${NUKTA}/j`, "বই/jz", "দুই শব্দ/k", "*পোষাক/", "আ./"].join("\n");
  const { aff, dic: out, stats } = buildDictionary(AFF, dic);

  assert.equal(stats.flagAliases.j, "A");
  assert.deepEqual(out.trim().split("\n"), ["3", `পা${YA}${NUKTA}/kjA`, "বই/jA", "আ."]);
  assert.equal(stats.duplicatesMerged, 1);
  assert.equal(stats.unknownFlagsDropped, 1);
  assert.deepEqual(stats.rejected, ["দুই শব্দ/k", "*পোষাক/"]);

  assert.match(aff, /^SET UTF-8\nFLAG UTF-8\n# Copyright/);
  assert.match(aff, /^SFX k Y 2$/m);
  assert.match(aff, /^PFX A Y 1\nPFX A 0 অ \.$/m);
  assert.match(aff, /^REP 1\nREP শ স$/m);
  assert.doesNotMatch(aff, /MAP/);
});

test("built dictionary accepts noun case endings", async () => {
  const dir = new URL("../dictionary/", import.meta.url);
  const [aff, dic] = await Promise.all([
    readFile(new URL("bn_BD.aff", dir), "utf8"),
    readFile(new URL("bn_BD.dic", dir), "utf8"),
  ]);
  const checker = createSpellChecker({ aff, dic });

  for (const word of ["সাইটে", "সাইটের", "অয়েলগুলোর", "বইগুলোতে", "অয়েলের", "ফোনটাতে", "খেলাগুলোতে", "ছেলেগুলোকে"]) {
    assert.ok(checker.correct(word), word);
  }
  for (const word of ["সাইটর", "অয়েলর", "সাইটএর"]) {
    assert.ok(!checker.correct(word), word);
  }
});
