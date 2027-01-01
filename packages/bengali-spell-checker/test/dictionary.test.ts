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

test("nouns ending in independent আ উ এ ও take the genitive র; ই keeps য়ের", async () => {
  const { aff, dic } = buildDictionary(NOUN_AFF, "1\nবই\n", "রেডিও/noun\nআইইউ/noun\nএআই/noun\n");
  const checker = await createSpellChecker({ aff, dic });
  for (const word of ["রেডিওর", "রেডিওরই", "রেডিওয়ের", "আইইউর", "এআইয়ের"]) {
    assert.ok(checker.correct(word), word);
  }
  assert.ok(!checker.correct("এআইর"));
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

test("abbreviations, weak noun flags, and frequent bare stems gain case", async () => {
  const freq = ["ঘুষ\t619", "ইশতেহার\t429", "ফিনিশিং\t108", "ইশা\t204", "দেন\t57972", "দ্য\t87049"].join("\n");
  const aff = [NOUN_AFF, "SFX X Y 1", "SFX X 0 স .", "SFX l Y 1", "SFX l 0 ই .", "SFX v Y 1", "SFX v 0 ই ."].join(
    "\n",
  );
  const dic = [
    "12",
    "এডিবি/c",
    "পিবিআই/c",
    "বাফুফে/c",
    "শট/X",
    "প্রশ্নফাঁস/l",
    "ঘুষ",
    "ইশতেহার",
    "ফিনিশিং",
    "ইশা",
    "দেন",
    "দ্য",
    "ঠেকানো/v",
  ].join("\n");
  const built = buildDictionary(aff, dic, "গুগল\n", "", freq);
  const flagsOf = (stem: string) => built.dic.match(new RegExp(`^${stem}/(.*)$`, "m"))?.[1] ?? "";
  const caseFlag = [...flagsOf("এডিবি")].find((flag) => flag !== "j");
  assert.ok(caseFlag);
  for (const stem of ["এডিবি", "পিবিআই", "বাফুফে", "শট", "প্রশ্নফাঁস", "ঘুষ", "ইশতেহার", "ফিনিশিং", "ইশা"]) {
    assert.ok(flagsOf(stem).includes(caseFlag), stem);
  }
  assert.equal(flagsOf("শট").includes("X"), true);
  assert.equal(flagsOf("দেন"), "");
  assert.equal(flagsOf("দ্য"), "");
  assert.equal(flagsOf("ঠেকানো"), "v");
  assert.match(built.dic, /^গুগল$/m);
  assert.match(built.aff, new RegExp(`^SFX ${caseFlag} 0 র াহ$`, "m"));
  assert.match(built.aff, new RegExp(`^SFX ${caseFlag} 0 য়ে ঁ$`, "m"));
  assert.match(built.aff, new RegExp(`^SFX ${caseFlag} 0 য়ের \\[অআইঈউঊএঐওঔ\\]$`, "m"));

  const checker = await createSpellChecker(built);
  for (const word of [
    "এডিবির",
    "পিবিআইয়ের",
    "পিবিআইয়ে",
    "বাফুফের",
    "বাফুফেতে",
    "শটে",
    "শটের",
    "প্রশ্নফাঁসের",
    "ঘুষের",
    "ইশতেহারে",
    "ইশতেহারের",
    "ফিনিশিংয়ে",
    "ফিনিশিংয়ের",
    "ইশার",
    "ইশাকে",
  ]) {
    assert.ok(checker.correct(word), word);
  }
  assert.equal(checker.correct("দেনের"), false);
  assert.equal(checker.correct("দ্যের"), false);
});

test("chandrabindu and allah-type genitives are case endings", async () => {
  const affix = [NOUN_AFF, "SFX p Y 1", "SFX p 0 বাসী .", "SFX P Y 1", "SFX P 0 দের .", "SFX a Y 1", "SFX a 0 দের ."].join(
    "\n",
  );
  const { aff, dic } = buildDictionary(affix, "3\nসোনারগাঁ/p\nহিজবুল্লাহ/P\nশাহ/a\n");
  const checker = await createSpellChecker({ aff, dic });
  for (const word of ["সোনারগাঁয়ে", "সোনারগাঁয়ের", "সোনারগাঁর", "সোনারগাঁকে", "হিজবুল্লাহর", "শাহর"]) {
    assert.ok(checker.correct(word), word);
  }
  assert.equal(checker.correct("হিজবুল্লাহের"), true);
});

test("ীয় is granted only for consonant stems the frequency file attests", async () => {
  const affix = [NOUN_AFF, "SFX r Y 1", "SFX r 0 ের ."].join("\n");
  const without = buildDictionary(affix, "2\nজাত/r\nশ্রদ্ধাভাজন/r\n");
  assert.doesNotMatch(without.aff, /ীয়/);
  const freq = ["জাতীয়\t5", "ভারতীয়\t5", "স্থানীয়\t5", "ধর্মীয়\t5", "কেন্দ্রীয়\t5"].join("\n");
  const withIyya = buildDictionary(affix, "2\nজাত/r\nশ্রদ্ধাভাজন/r\n", "", "", freq);
  const checker = await createSpellChecker(withIyya);
  assert.equal(checker.correct("জাতীয়"), true);
  assert.equal(checker.correct("শ্রদ্ধাভাজনীয়"), false);
});

test("the reversed ঘ prefix and the unraised verb suffixes", async () => {
  const aff = [
    "CIRCUMFIX X",
    "PFX Z Y 4",
    "PFX Z ক ক/X ক[^ুি]",
    "PFX Z ঘ ঘ/X [^ুি]ঘ",
    "PFX Z ঠ ঠ/X ঠ[^ুি]",
    "PFX Z দ দ/X দ[^ুি]",
    "PFX x Y 2",
    "PFX x ঠে ঠি/X ঠে",
    "PFX x দে দি/X দে",
    "SFX Z Y 1",
    "SFX Z 0 স .",
    "SFX v Y 3",
    "SFX v নো বে/ZX নো",
    "SFX v ানো িয়ে/xX [^য়]ানো",
    "SFX v ওয়া ইনি/xX ওয়া",
  ].join("\n");
  const built = buildDictionary(aff, "3\nঘটানো/v\nঠেকানো/v\nদেওয়া/v\n");
  assert.match(built.aff, /ঘ\[\^ুি\]/);
  assert.doesNotMatch(built.aff, /\[\^ুি\]ঘ/);
  const checker = await createSpellChecker(built);
  for (const word of ["ঘটাবে", "ঠেকিয়ে", "দেইনি"]) assert.ok(checker.correct(word), word);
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

test("a stem removal of a listed word resets it to the list's flags", () => {
  const aff = "SET UTF-8\nFLAG UTF-8\nSFX h Y 1\nSFX h 0 রা .\n";
  const { dic } = buildDictionary(aff, "1\nআরো/h\n", "আরো\n", "আরো/stem\n");
  assert.match(dic, /^আরো$/m);
  assert.doesNotMatch(dic, /^আরো\//m);
});

test("the bare ী suffix stays only where Wikipedia does not prefer stem+ি", () => {
  const aff = "SET UTF-8\nFLAG UTF-8\nSFX দ Y 1\nSFX দ 0 ী .\n";
  const { dic, stats } = buildDictionary(
    aff,
    "3\nজাপান/দ\nজ্ঞান/দ\nকাগজ/দ\n",
    "",
    "",
    "জাপানি\t100\nজাপানী\t10\nজ্ঞানী\t100\n",
  );
  assert.match(dic, /^জাপান$/m);
  assert.match(dic, /^জ্ঞান\/দ$/m);
  assert.match(dic, /^কাগজ\/দ$/m);
  assert.equal(stats.longISuffixDropped, 1);
});

test("a danda typed into a word is dropped and words with ’ are rejected", () => {
  const aff = "SET UTF-8\nFLAG UTF-8\nSFX P Y 1\nSFX P 0 রা .\n";
  const { dic, stats } = buildDictionary(aff, "4\nঅনুবাদক\u09E4/P\nসাভার\u0964\nকা’বা\nবই\n");
  assert.match(dic, /^অনুবাদক\/P$/m);
  assert.match(dic, /^সাভার$/m);
  assert.doesNotMatch(dic, /’|\u09E4|\u0964/);
  assert.ok(stats.rejected.includes("কা’বা"));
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
    "শটে",
    "ঘুষের",
    "ইশতেহারের",
    "প্রশ্নফাঁসের",
    "ভূমিধসের",
    "ড্রেসিংরুমে",
    "ক্রীড়াঙ্গনে",
    "হান্ড্রেডের",
    "আমদানিকারকদের",
    "ইঁদুরদের",
    "এডিবির",
    "পিবিআইয়ের",
    "বাফুফের",
    "মাউশির",
    "ফিনিশিংয়ে",
    "ভোটিংয়ে",
    "রেকর্ডিংয়ে",
    "সোনারগাঁয়ে",
    "হিজবুল্লাহর",
    "শাহর",
    "ঠেকিয়ে",
    "ঘটাবে",
    "দেইনি",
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

test("built dictionary accepts science vocabulary and its inflections", async () => {
  const dir = new URL("../dictionary/", import.meta.url);
  const [aff, dic, compounds] = await Promise.all([
    readFile(new URL("bn_BD.aff", dir), "utf8"),
    readFile(new URL("bn_BD.dic", dir), "utf8"),
    readFile(new URL("bn_BD.compounds", dir), "utf8"),
  ]);
  const checker = await createSpellChecker({ aff, dic, compounds });
  for (const word of [
    "সালোকসংশ্লেষণ",
    "সালোকসংশ্লেষণে",
    "মাইটোকন্ড্রিয়া",
    "মাইটোকন্ড্রিয়ার",
    "পিথাগোরাসের",
    "রূপান্তরগুলি",
    "চলকগুলোর",
    "ফুসফুসীয়",
    "নিউটনীয়",
    "বলবিজ্ঞান",
    "স্নায়ুবিজ্ঞানী",
    "রেডিওর",
    "খ্রিষ্টপূর্বাব্দে",
  ]) {
    assert.ok(checker.correct(word), word);
  }
  for (const word of ["সালেকসংশ্লেষণ", "গনতন্ত্র", "যাদুঘর", "দশনীয়"]) {
    assert.ok(!checker.correct(word), word);
  }
});

test("built dictionary flags the fixed misspellings in both modes", async () => {
  const dir = new URL("../dictionary/", import.meta.url);
  const read = (name: string) => readFile(new URL(name, dir), "utf8");
  const [aff, dic, variants, names, removals] = await Promise.all(
    ["bn_BD.aff", "bn_BD.dic", "bn_BD.variants", "bn_BD.names", "bn_BD.removals"].map(read),
  );
  const checker = await createSpellChecker({ aff, dic, variants, names, removals });
  // Junk entries and over-general rules in the source dictionary.
  const misspelled = ["জাপানী", "পার্টী", "উসমানী", "পর্য্যন্ত", "বিষদ", "কম্পানির", "গনিত", "আরোও", "কর্ণেল"];
  const standard = ["জাপানি", "জ্ঞানী", "দেয়াল", "দেয়ালে", "দেয়ালের", "অনুবাদক", "বিদআত", "খ্রিষ্টান", "পরিবর্তী", "ইউজ"];
  const variant = ["খ্রিস্টান", "উদঘাটন", "চক্রবর্ত্তী", "রপ্তানী", "আরো", "পরিবর্তীতে"];
  for (const strict of [false, true]) {
    checker.setStrict(strict);
    for (const word of misspelled) assert.equal(checker.correct(word), false, `${word}, strict ${strict}`);
    for (const word of standard) assert.equal(checker.correct(word), true, `${word}, strict ${strict}`);
    for (const word of variant) assert.equal(checker.correct(word), !strict, `${word}, strict ${strict}`);
  }
  assert.equal(checker.suggest("দেয়ালের", 3).length, 0);
  assert.equal(checker.suggest("পরিবর্তীতে", 3)[0], "পরবর্তীকালে");
});
