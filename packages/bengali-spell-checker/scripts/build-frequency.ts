// Usage: tsx scripts/build-frequency.ts
// Reads data/generated/bnwiki-freq.tsv and keeps words the built dictionary accepts.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadSpellChecker } from "../src/node.ts";
import { normalize } from "../src/normalize.ts";

const packageDir = resolve(import.meta.dirname, "..");
const sourcePath = resolve(packageDir, "data/generated/bnwiki-freq.tsv");
const outPath = resolve(packageDir, "data/word-frequency.tsv");
const docMin = 3;
const limit = 100_000;
const header =
  "# Derived from Bengali Wikipedia (CC BY-SA 4.0), https://dumps.wikimedia.org/bnwiki/";

const totals = new Map<string, number>();
for (const line of (await readFile(sourcePath, "utf8")).split("\n")) {
  if (line.length === 0) continue;
  const [raw, countText, docText] = line.split("\t");
  if (raw === undefined || countText === undefined || docText === undefined) continue;
  const count = Number(countText);
  const docCount = Number(docText);
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(docCount) || docCount < docMin) {
    continue;
  }
  const word = normalize(raw);
  if (word.length === 0) continue;
  const prev = totals.get(word);
  if (prev === undefined || count > prev) totals.set(word, count);
}

const rows = [...totals.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const checker = await loadSpellChecker({ strict: false });
const kept: string[] = [];
let seen = 0;
for (const [word, count] of rows) {
  seen += 1;
  if (checker.correct(word)) {
    kept.push(`${word}\t${count}`);
    if (kept.length === limit) break;
  }
  if (seen % 50000 === 0) console.error(`checked ${seen}, kept ${kept.length}`);
}

await writeFile(outPath, `${header}\n${kept.join("\n")}\n`);
console.log(`word-frequency: ${kept.length} words, scanned ${seen} of ${rows.length}`);
