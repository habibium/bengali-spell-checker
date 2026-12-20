// Usage: tsx scripts/compound-heads.ts [out.tsv]
// word-frequency.tsv keeps only words the dictionary already accepts, so rejected
// compounds are read from the unfiltered Wikipedia counts that file is built from.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createSpellChecker, normalize } from "../src/node.ts";

const packageDir = resolve(import.meta.dirname, "..");
const outPath =
  process.argv[2] ??
  "/tmp/claude-1000/-home-habib-Code-bengali-spell-checker/14da7833-6b91-431a-9180-9ec192b64041/scratchpad/compound-heads.tsv";

const RAW_ENDINGS = [
  "েরই",
  "েরও",
  "েরাও",
  "েরাই",
  "দেরও",
  "দেরই",
  "দেরকে",
  "কেই",
  "কেও",
  "রাও",
  "রাই",
  "তেই",
  "তেও",
  "য়েরই",
  "য়েরও",
  "েরা",
  "য়ের",
  "দের",
  "েই",
  "েও",
  "রই",
  "রও",
  "য়ে",
  "তে",
  "ের",
  "কে",
  "রা",
  "য়",
  "ে",
  "র",
];

interface Example {
  word: string;
  count: number;
}

interface HeadStats {
  compounds: number;
  frequency: number;
  examples: Example[];
  seen: Set<string>;
}

const dictionaryDir = new URL("../dictionary/", import.meta.url);
const [aff, dic, freq, variants, removals, names] = await Promise.all([
  readFile(new URL("bn_BD.aff", dictionaryDir), "utf8"),
  readFile(new URL("bn_BD.dic", dictionaryDir), "utf8"),
  readFile(new URL("bn_BD.freq", dictionaryDir), "utf8"),
  readFile(new URL("bn_BD.variants", dictionaryDir), "utf8"),
  readFile(new URL("bn_BD.removals", dictionaryDir), "utf8"),
  readFile(new URL("bn_BD.names", dictionaryDir), "utf8"),
]);
const checker = await createSpellChecker({ aff, dic, freq, variants, removals, names }, { strict: false });
const accepted = new Map<string, boolean>();

function remembers(word: string): boolean {
  const hit = accepted.get(word);
  if (hit !== undefined) return hit;
  const ok = checker.correct(word);
  accepted.set(word, ok);
  return ok;
}

const endings = [...new Set(RAW_ENDINGS.map((ending) => normalize(ending)))].sort(
  (a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0),
);

const totals = new Map<string, number>();
await addCounts(resolve(packageDir, "data/word-frequency.tsv"), totals);
const generated = resolve(packageDir, "data/generated/bnwiki-freq.tsv");
try {
  await addCounts(generated, totals, true);
} catch (error) {
  if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error;
}

const heads = new Map<string, HeadStats>();
let checked = 0;
let rejected = 0;
for (const [word, count] of totals) {
  checked += 1;
  if (checked % 100000 === 0) console.error(`checked ${checked}, heads ${heads.size}`);
  if (!worthSplitting(word) || remembers(word)) continue;
  rejected += 1;
  const splits = new Map<string, true>();
  const chars = [...word];
  for (let i = 1; i < chars.length; i++) {
    const left = chars.slice(0, i).join("");
    const right = chars.slice(i).join("");
    if (left.endsWith("\u09CD") || baseLetters(left) < 2 || baseLetters(right) < 2) continue;
    if (!remembers(left) || !remembers(right)) continue;
    const head = stripCase(right);
    if (!head || splits.has(head)) continue;
    splits.set(head, true);
    const stats = heads.get(head) ?? { compounds: 0, frequency: 0, examples: [], seen: new Set() };
    if (stats.seen.has(word)) {
      heads.set(head, stats);
      continue;
    }
    stats.seen.add(word);
    stats.compounds += 1;
    stats.frequency += count;
    stats.examples.push({ word, count });
    stats.examples.sort((a, b) => b.count - a.count || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
    if (stats.examples.length > 5) stats.examples.length = 5;
    heads.set(head, stats);
  }
}

const rows = [...heads.entries()]
  .filter(([, stats]) => stats.compounds >= 2)
  .sort((a, b) => b[1].compounds - a[1].compounds || b[1].frequency - a[1].frequency || (a[0] < b[0] ? -1 : 1));

const lines = ["head\tcompounds\tfrequency\tex1\tex2\tex3\tex4\tex5"];
for (const [head, stats] of rows) {
  const examples = stats.examples.map((item) => item.word);
  while (examples.length < 5) examples.push("");
  lines.push([head, String(stats.compounds), String(stats.frequency), ...examples].join("\t"));
}
await writeFile(outPath, `${lines.join("\n")}\n`);
console.error(
  `compound heads: ${rows.length} (checked ${checked}, rejected ${rejected}, cached ${accepted.size}) -> ${outPath}`,
);

async function addCounts(path: string, into: Map<string, number>, fillOnlyMissing = false): Promise<void> {
  const text = await readFile(path, "utf8");
  for (const raw of text.split("\n")) {
    if (raw.length === 0 || raw.startsWith("#")) continue;
    const [token, countText] = raw.split("\t");
    if (!token || countText === undefined) continue;
    const count = Number(countText);
    if (!Number.isSafeInteger(count) || count <= 0) continue;
    const word = normalize(token);
    if (!word) continue;
    if (fillOnlyMissing && into.has(word)) continue;
    into.set(word, (into.get(word) ?? 0) + count);
  }
}

function worthSplitting(word: string): boolean {
  if (baseLetters(word) < 4) return false;
  for (const ch of word) {
    const code = ch.codePointAt(0);
    if (code === undefined) return false;
    if (code < 0x80 || (code >= 0x09e6 && code <= 0x09ef)) return false;
  }
  return true;
}

function baseLetters(word: string): number {
  let count = 0;
  for (const ch of word) {
    const code = ch.codePointAt(0);
    if (code !== undefined && isBaseLetter(code)) count += 1;
  }
  return count;
}

function isBaseLetter(code: number): boolean {
  return (
    (code >= 0x0985 && code <= 0x098c) ||
    (code >= 0x098f && code <= 0x0990) ||
    (code >= 0x0993 && code <= 0x0994) ||
    (code >= 0x0995 && code <= 0x09b9) ||
    code === 0x09ce ||
    (code >= 0x09dc && code <= 0x09df) ||
    (code >= 0x09e0 && code <= 0x09e1) ||
    (code >= 0x09f0 && code <= 0x09f1)
  );
}

function startsWithVowelSign(ending: string): boolean {
  const code = ending.codePointAt(0);
  return code !== undefined && ((code >= 0x09be && code <= 0x09cc) || code === 0x09d7);
}

function stripCase(right: string): string {
  let vowel = "";
  let vowelLength = 0;
  let other = "";
  let otherLength = 0;
  for (const ending of endings) {
    if (ending.length >= right.length || !right.endsWith(ending)) continue;
    const stem = right.slice(0, right.length - ending.length);
    if (baseLetters(stem) < 2 || !remembers(stem)) continue;
    if (startsWithVowelSign(ending)) {
      if (ending.length > vowelLength) {
        vowel = stem;
        vowelLength = ending.length;
      }
    } else if (ending.length > otherLength) {
      other = stem;
      otherLength = ending.length;
    }
  }
  if (vowel) return vowel;
  if (other) return other;
  return right;
}
