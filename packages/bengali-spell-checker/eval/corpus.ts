// Usage: tsx eval/corpus.ts <dir> [--out file.tsv] [--suggest N]
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { normalize } from "../src/normalize.ts";
import { loadSpellChecker } from "../src/node.ts";
import { tokenize } from "../src/tokenize.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string" },
    suggest: { type: "string", default: "3" },
  },
});

const dir = positionals[0];
const suggestN = Number(values.suggest);
if (!dir || positionals.length !== 1 || !Number.isInteger(suggestN) || suggestN < 0) {
  console.error("Usage: tsx eval/corpus.ts <dir> [--out file.tsv] [--suggest N]");
  process.exit(1);
}

async function listTexts(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(current: string): Promise<void> {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && entry.name.endsWith(".txt")) out.push(path);
    }
  }
  await walk(root);
  out.sort();
  return out;
}

interface Row {
  count: number;
  files: Set<string>;
  context: string;
}

/** About six whitespace-separated words: three before the token and two after. */
function snippet(text: string, start: number, end: number): string {
  const before = text.slice(Math.max(0, start - 180), start).split(/\s+/).filter(Boolean).slice(-3);
  const after = text.slice(end, end + 180).split(/\s+/).filter(Boolean).slice(0, 2);
  return [...before, text.slice(start, end), ...after].join(" ").replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

const files = await listTexts(dir);
const checker = await loadSpellChecker({ strict: false });
const rows = new Map<string, Row>();
let tokens = 0;
let flagged = 0;

for (const file of files) {
  const text = await readFile(file, "utf8");
  for (const token of tokenize(text)) {
    tokens++;
    const word = normalize(token.word);
    if (checker.correct(word)) continue;
    flagged++;
    let row = rows.get(word);
    if (!row) {
      row = { count: 0, files: new Set(), context: snippet(text, token.start, token.end) };
      rows.set(word, row);
    }
    row.count++;
    row.files.add(file);
  }
}

const ranked = [...rows.entries()].sort(
  (a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], "bn"),
);

if (values.out) {
  const header = ["word", "count", "files", ...Array.from({ length: suggestN }, (_, i) => `suggestion${i + 1}`), "context"];
  const lines = [header.join("\t")];
  let suggested = 0;
  for (let i = 0; i < ranked.length; i++) {
    const [word, row] = ranked[i]!;
    const want = row.count >= 2 || i < 300;
    const suggestions = want ? checker.suggest(word, suggestN) : [];
    if (want) {
      suggested++;
      if (suggested % 100 === 0) console.error(`suggestions ${suggested}`);
    }
    const cells = [
      word,
      String(row.count),
      String(row.files.size),
      ...Array.from({ length: suggestN }, (_, k) => suggestions[k] ?? ""),
      row.context,
    ].map((cell) => cell.replace(/[\t\r\n]+/g, " "));
    lines.push(cells.join("\t"));
  }
  await writeFile(values.out, `${lines.join("\n")}\n`);
}

const pct = tokens === 0 ? "0.00" : ((flagged / tokens) * 100).toFixed(2);
console.log(`files ${files.length} | bengali tokens ${tokens} | flagged ${flagged} (${pct}%) | distinct ${rows.size}`);
