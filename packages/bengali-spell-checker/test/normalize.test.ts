import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize } from "../src/normalize.ts";

test("precomposed and decomposed nukta letters compare equal", () => {
  assert.equal(normalize("ঢাকা\u09DF"), normalize("ঢাকায়"));
  assert.equal(normalize("বা\u09DCি"), "বাড়ি");
});

test("joiners are removed", () => {
  assert.equal(normalize("র\u200D্যাব"), "র্যাব");
  assert.equal(normalize("আল্লাহ্\u200C"), "আল্লাহ্");
});

test("nukta on a consonant without a nukta letter is dropped", () => {
  assert.equal(normalize("সিরিজ\u09BC"), "সিরিজ");
  assert.equal(normalize("জ\u09BC"), "জ");
  assert.equal(normalize("ফ\u09BC"), "ফ");
  assert.equal(normalize("ক\u09BC"), "ক");
  assert.equal(normalize("খ\u09BC"), "খ");
  assert.equal(normalize("গ\u09BC"), "গ");
  assert.equal(normalize("ব\u09BC"), "ব");
  assert.equal(normalize("আমাজ\u09BCন"), "আমাজন");
  assert.equal(normalize("য়").charCodeAt(normalize("য়").length - 1), 0x09bc);
  assert.equal(normalize("ড়"), "ড়");
});

test("nukta after ya-phala becomes ya-phala", () => {
  assert.equal(normalize("মধ\u09CDয়ে"), "মধ্যে");
  assert.equal(normalize("মধ\u09CD\u09AF\u09BCে"), "মধ্যে");
  assert.equal(normalize("সাফল\u09CDয়ের"), "সাফল্যের");
});

test("old khanda ta folds and real conjuncts stay", () => {
  assert.equal(normalize("ত\u09CD\u200D"), "ৎ");
  assert.equal(normalize("ভবিষ্যত\u09CD"), "ভবিষ্যৎ");
  assert.equal(normalize("ভবিষ্যত\u09CD আছে"), "ভবিষ্যৎ আছে");
  assert.equal(normalize("ত\u09CD"), "ত\u09CD");
  assert.equal(normalize("ত্ত"), "ত্ত");
  assert.equal(normalize("ত্ব"), "ত্ব");
  assert.equal(normalize("ত্র"), "ত্র");
  assert.equal(normalize("ত্ম"), "ত্ম");
  assert.equal(normalize("ত্য"), "ত্য");
  assert.equal(normalize("উত্স"), "উৎস");
  assert.equal(normalize("সাক্ষাত্কার"), "সাক্ষাৎকার");
  assert.equal(normalize("উত্থান"), "উত্থান");
});
