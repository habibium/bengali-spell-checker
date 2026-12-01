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

test("a negated class missing its opening bracket is repaired", () => {
  const aff = ["SFX v Y 1", `SFX v 0 ব ^${YYA_PRECOMPOSED}া]া`].join("\n");
  const { aff: out } = buildDictionary(aff, "1\nজান/v\n");
  assert.match(out, new RegExp(`^SFX v 0 ব \\[\\^া${NUKTA}\\]া$`, "m"));
  assert.match(out, new RegExp(`^SFX v 0 ব \\[\\^${YA}\\]${NUKTA}া$`, "m"));
});

test("an unbalanced condition that is not a missing opening bracket throws", () => {
  assert.throws(
    () => buildDictionary(["SFX v Y 1", `SFX v 0 ব ${YYA_PRECOMPOSED}]`].join("\n"), "1\nজান\n"),
    /Unbalanced affix condition/,
  );
  assert.throws(
    () => buildDictionary(["SFX v Y 1", "SFX v 0 ব [া"].join("\n"), "1\nজান\n"),
    /Unbalanced affix condition/,
  );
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
  `MAP ${YYA_PRECOMPOSED}(${YA}${NUKTA}) (character sequence)`,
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

test("MAP notes are dropped and only real differences are kept", () => {
  const aff = [
    "MAP 4",
    `MAP ${YA}${NUKTA}\t(${YYA_PRECOMPOSED})  (character sequence)`,
    `MAP ${"ড"}${NUKTA}\t(\u09DC)  ("fi" compatibility characters for Unicode fi ligature)`,
    `MAP\t${"ঢ"}${NUKTA}\t(\u09DD)  ("fi" compatibility characters for Unicode fi ligature)`,
    "MAP কখ (kept pair)",
  ].join("\n");
  const { aff: out } = buildDictionary(aff, "1\nবই\n");
  assert.equal(out.match(/^MAP /gm)?.length, 2);
  assert.match(out, /^MAP 1\nMAP কখ$/m);
  assert.doesNotMatch(out, /character sequence|compatibility|kept pair/);
});

const NOUN_AFF = [
  "SFX j Y 3",
  "SFX j 0 গুলোর .",
  "SFX j 0 গুলির .",
  "SFX j 0 গুলার .",
  "SFX L Y 1",
  "SFX L 0 গুলো .",
].join("\n");

test("addition lines grant noun flags", async () => {
  const extra = "# comment\n\nফেসবুক/noun\nগুগল\n";
  const { aff, dic } = buildDictionary(NOUN_AFF, "1\nবই\n", extra);
  const line = dic.trim().split("\n").find((l) => l.startsWith("ফেসবুক/"));
  assert.ok(line);
  const flags = line.slice("ফেসবুক/".length);
  assert.ok(flags.includes("L"));
  assert.ok(flags.includes("j"));
  const caseFlag = [...flags].find((f) => f !== "L" && f !== "j");
  assert.ok(caseFlag);
  assert.match(aff, new RegExp(`^SFX ${caseFlag} .* ের `, "m"));
  assert.match(dic, /^গুগল$/m);
  assert.doesNotMatch(dic, /comment/);

  const checker = await createSpellChecker({ aff, dic });
  assert.ok(checker.correct("ফেসবুক"));
  assert.ok(checker.correct("ফেসবুকে"));
  assert.ok(checker.correct("ফেসবুকের"));
  assert.ok(checker.correct("ফেসবুকরা"));
  assert.ok(checker.correct("ফেসবুকদের"));
  assert.ok(checker.correct("ফেসবুকেরা"));
  assert.ok(!checker.correct("ফেসবুকর"));
  assert.ok(checker.correct("গুগল"));
  assert.ok(!checker.correct("গুগলের"));
});

test("anusvara-final nouns take য়ে and য়ের", async () => {
  const { aff, dic } = buildDictionary(NOUN_AFF, "1\nবই\n", "হুয়াং/noun\nব্যাংকিং/noun\nরং/noun\n");
  const checker = await createSpellChecker({ aff, dic });
  for (const word of ["হুয়াংয়ে", "হুয়াংয়ের", "হুয়াংকে", "হুয়াংরা", "হুয়াংদের", "ব্যাংকিংয়ে", "রংয়ের"]) {
    assert.ok(checker.correct(word), word);
  }
  for (const word of ["হুয়াংএর", "হুয়াংের", "হুয়াংে", "হুয়াংয়েরই", "হুয়াংয়েরও", "হুয়াংকেই", "হুয়াংকেও", "রংএর"]) {
    assert.ok(!checker.correct(word), word);
  }
});

test("consonant-final human nouns take person plurals", async () => {
  const aff = ["SFX h Y 1", "SFX h 0 দের ."].join("\n");
  const { aff: built, dic } = buildDictionary(aff, "1\nশ্রমিক/h\n");
  const checker = await createSpellChecker({ aff: built, dic });
  assert.ok(checker.correct("শ্রমিকরা"));
  assert.ok(checker.correct("শ্রমিকদের"));
  assert.ok(checker.correct("শ্রমিকদেরকে"));
  assert.ok(!checker.correct("শ্রমিকর"));
});

test("noun marks and frequent bare stems gain case flags", () => {
  const aff = [NOUN_AFF, "SFX r Y 1", "SFX r 0 ের ."].join("\n");
  const { dic, stats } = buildDictionary(
    aff,
    "3\nদুর্বৃত্ত/r\nমুমিন\nঅব\n",
    "কেবল\n",
    "",
    "মুমিন\t20\nকেবল\t99\nঅব\t99\n",
  );
  const caseFlag = [...(dic.match(/^দুর্বৃত্ত\/(.*)$/m)?.[1] ?? "")].find((flag) => flag !== "r");
  assert.ok(caseFlag);
  assert.match(dic, new RegExp(`^মুমিন/${caseFlag}$`, "m"));
  assert.match(dic, /^কেবল$/m);
  assert.match(dic, /^অব$/m);
  assert.equal(stats.nounCaseFromFrequency, 1);
  assert.ok(stats.nounCaseFlagsAdded >= 2);
});

test("the কেনা class is the high stem with the verb flag", () => {
  const aff = [
    "SFX v Y 1",
    "SFX v া েছি/l .",
    "PFX l Y 1",
    "PFX l কে কি/X কে",
    "SFX i Y 1",
    "SFX i 0 ই .",
    "SFX ট Y 1",
    "SFX ট 0 সংক্রান্ত .",
    "SFX a Y 1",
    "SFX a 0 দের .",
  ].join("\n");
  const { dic, stats } = buildDictionary(aff, "4\nকেনা/iট\nকিনা\nসেনা/a\nসিনা\n");
  assert.match(dic, /^কিনা\/v$/m);
  assert.match(dic, /^সিনা$/m);
  assert.equal(stats.verbClassStems, 1);
});

test("a malformed additions line throws", () => {
  assert.throws(() => buildDictionary(NOUN_AFF, "1\nবই\n", "ফেসবুক/verb\n"));
  assert.throws(() => buildDictionary(NOUN_AFF, "1\nবই\n", "দুই শব্দ\n"));
});

test("stem removals drop the stem and exact removals stay in the word list", () => {
  const { dic, removals } = buildDictionary("SET UTF-8\n", "3\nজংগল\nপোষাক\nপোশাক\n", "", "জংগল/stem\nপোষাক\n");
  assert.doesNotMatch(dic, /^জংগল$/m);
  assert.match(dic, /^পোষাক$/m);
  assert.match(dic, /^পোশাক$/m);
  assert.match(removals, /^পোষাক$/m);
  assert.doesNotMatch(removals, /জংগল/);
});

test("a malformed removals line throws", () => {
  assert.throws(() => buildDictionary("SET UTF-8\n", "1\nবই\n", "", "বই/noun\n"));
});

test("built dictionary accepts noun case endings", async () => {
  const dir = new URL("../dictionary/", import.meta.url);
  const [aff, dic] = await Promise.all([
    readFile(new URL("bn_BD.aff", dir), "utf8"),
    readFile(new URL("bn_BD.dic", dir), "utf8"),
  ]);
  const checker = await createSpellChecker({ aff, dic });

  for (const word of [
    "সাইটে",
    "সাইটের",
    "অয়েলগুলোর",
    "বইগুলোতে",
    "অয়েলের",
    "ফোনটাতে",
    "খেলাগুলোতে",
    "ছেলেগুলোকে",
    "চিকিৎসকরা",
    "শ্রমিকরা",
    "গবেষকরা",
    "সাংবাদিকরা",
    "বিশ্লেষকরা",
    "নেতাকর্মীদের",
    "দুর্বৃত্তরা",
    "দুর্বৃত্তের",
    "মুমিনের",
    "মুমিনরা",
    "তফসিলে",
    "বোলিংয়ে",
    "বোলিংয়ের",
    "রংয়ের",
    "ইয়ংয়ের",
  ]) {
    assert.ok(checker.correct(word), word);
  }
  for (const word of ["সাইটর", "অয়েলর", "সাইটএর", "সাংবাদিকর"]) {
    assert.ok(!checker.correct(word), word);
  }
});

test("built frequency table ranks the common exam word first", async () => {
  const dir = new URL("../dictionary/", import.meta.url);
  const [aff, dic, freq] = await Promise.all([
    readFile(new URL("bn_BD.aff", dir), "utf8"),
    readFile(new URL("bn_BD.dic", dir), "utf8"),
    readFile(new URL("bn_BD.freq", dir), "utf8"),
  ]);
  assert.equal(freq.startsWith("#"), false);
  assert.match(freq.split("\n")[0] ?? "", /\t/);
  const checker = await createSpellChecker({ aff, dic, freq });
  assert.equal(checker.suggest("পরিক্ষায়", 1)[0], "পরীক্ষায়");
});

test("built dictionary accepts colloquial futures and extra words", async () => {
  const dir = new URL("../dictionary/", import.meta.url);
  const [aff, dic] = await Promise.all([
    readFile(new URL("bn_BD.aff", dir), "utf8"),
    readFile(new URL("bn_BD.dic", dir), "utf8"),
  ]);
  const checker = await createSpellChecker({ aff, dic });

  for (const word of [
    "করবো",
    "করব",
    "খুলবো",
    "দিবো",
    "দিব",
    "যাবো",
    "খাবো",
    "অফিসিয়াল",
    "র্যাংকিং",
    "ডেটাশিট",
    "শিটের",
    "ফেসবুকে",
    "কিনে",
    "কিনেছি",
    "কিনেছেন",
    "কিনব",
    "কিনতে",
    "শুনেছি",
    "বুনেছেন",
    "চিনব",
    "গুনতে",
    "তুলেছি",
    "খুলতে",
    "বুঝেছেন",
  ]) {
    assert.ok(checker.correct(word), word);
  }
  for (const word of ["করবেো", "সাইটর"]) {
    assert.ok(!checker.correct(word), word);
  }
});
