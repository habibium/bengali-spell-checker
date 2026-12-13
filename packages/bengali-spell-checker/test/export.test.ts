import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { classSwapsFromRust, keyPairsFromRust, parseRepTable } from "../scripts/export/hunspell.ts";

test("parseRepTable keeps order and anchors and rejects malformed lines", () => {
  assert.deepEqual(parseRepTable("# note\nন\tণ\n^ই\tঈ\nয$\tয়\n"), [
    ["ন", "ণ"],
    ["^ই", "ঈ"],
    ["য$", "য়"],
  ]);
  assert.throws(() => parseRepTable("ন\n"));
  assert.throws(() => parseRepTable("^$\tণ\n"));
});

test("the committed REP table parses", async () => {
  const table = parseRepTable(await readFile(new URL("../data/hunspell-rep.tsv", import.meta.url), "utf8"));
  assert.ok(table.length > 100);
  assert.ok(table.some(([from, to]) => from === "ী" && to === "ি"));
});

test("keyPairsFromRust reads the engine's key-slip table once per pair", async () => {
  const suggestRs = await readFile(new URL("../../../crates/bengali-spell-checker/src/suggest.rs", import.meta.url), "utf8");
  const pairs = keyPairsFromRust(suggestRs).map((pair) => pair.join(""));
  assert.ok(pairs.includes("কখ"));
  assert.ok(!pairs.includes("খক"));
  assert.equal(new Set(pairs).size, pairs.length);
});

test("classSwapsFromRust turns each confusion class into swaps both ways", async () => {
  const suggestRs = await readFile(new URL("../../../crates/bengali-spell-checker/src/suggest.rs", import.meta.url), "utf8");
  const swaps = classSwapsFromRust(suggestRs).map((pair) => pair.join(""));
  for (const swap of ["িী", "ীি", "নণ", "ণন", "শষ", "সশ"]) assert.ok(swaps.includes(swap), swap);
});
