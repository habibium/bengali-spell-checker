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
