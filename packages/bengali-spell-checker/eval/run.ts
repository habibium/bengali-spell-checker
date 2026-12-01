// Usage: node --expose-gc --import tsx eval/run.ts [--verbose]
import nspell from "nspell";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createSpellChecker, normalize, tokenize } from "../src/index.ts";

interface Engine {
  correct(word: string): boolean;
  suggest(word: string): string[];
}

interface TextSetResult {
  textWords: number;
  falsePositives: string[];
}

interface Report {
  loadMs: number;
  heapMb: number | null;
  pairs: number;
  caught: number;
  correctAccepted: number;
  top1: number;
  top5: number;
  suggestMedianMs: number;
  suggestP95Ms: number;
  texts: Record<TextSetId, TextSetResult>;
  checkMicrosPerWord: number;
  misses: { rejectedCorrect: string[]; acceptedMisspelling: string[] };
}

const packageDir = resolve(import.meta.dirname, "..");
const SOURCE_DIR = resolve(packageDir, "../../dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01");
const BUILT_DIR = join(packageDir, "dictionary");
const PAIRS_FILE = join(packageDir, "complex-words.txt");
const TEXT_SETS = [
  { id: "formal", label: "formal text", file: join(import.meta.dirname, "data/correct-text.txt") },
  { id: "informal", label: "informal text", file: join(import.meta.dirname, "data/informal-text.txt") },
] as const;

type TextSetId = (typeof TEXT_SETS)[number]["id"];

const { values } = parseArgs({ options: { verbose: { type: "boolean", default: false } } });

const gc = (globalThis as { gc?: () => void }).gc;

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

async function readDictionary(dir: string) {
  const [aff, dic, freq] = await Promise.all([
    readFile(join(dir, "bn_BD.aff"), "utf8"),
    readFile(join(dir, "bn_BD.dic"), "utf8"),
    readOptional(join(dir, "bn_BD.freq")),
  ]);
  return { aff, dic, freq };
}

async function loadEngine(kind: "source" | "built") {
  const data = await readDictionary(kind === "source" ? SOURCE_DIR : BUILT_DIR);
  gc?.();
  const heapBefore = process.memoryUsage().heapUsed;
  const started = performance.now();
  let engine: Engine;
  if (kind === "source") {
    // The dictionary as shipped, queried the way the old web app did: no normalization.
    const raw = nspell(data.aff, data.dic);
    engine = { correct: (w) => raw.correct(w), suggest: (w) => raw.suggest(w) };
  } else {
    const checker = await createSpellChecker(data);
    engine = { correct: (w) => checker.correct(w), suggest: (w) => checker.suggest(w, 10) };
  }
  const loadMs = performance.now() - started;
  gc?.();
  const heapMb = gc ? (process.memoryUsage().heapUsed - heapBefore) / 1e6 : null;
  return { engine, loadMs, heapMb };
}

async function readPairs(): Promise<[string, string][]> {
  const pairs: [string, string][] = [];
  for (const line of (await readFile(PAIRS_FILE, "utf8")).split("\n")) {
    if (!line.includes(" - ")) continue;
    const [wrong, right] = line.split(" - ", 2).map((s) => s.trim());
    if (wrong && right && !wrong.includes(" ") && !right.includes(" ")) pairs.push([wrong, right]);
  }
  const unique = new Map(pairs.map((p) => [p.join("\t"), p]));
  return [...unique.values()];
}

async function evaluateTextFile(engine: Engine, file: string): Promise<TextSetResult & { words: string[] }> {
  const lines = (await readFile(file, "utf8")).split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  const words = tokenize(lines.join("\n")).map((t) => t.word);
  return { words, textWords: words.length, falsePositives: words.filter((w) => !engine.correct(w)) };
}

function falsePositiveCounts(words: string[]): string {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts.entries()].map(([word, count]) => `${word} (${count})`).join(" ") || "none";
}

function percentile(sorted: number[], p: number) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

async function evaluate(kind: "source" | "built"): Promise<Report> {
  const { engine, loadMs, heapMb } = await loadEngine(kind);
  const pairs = await readPairs();
  const texts = {} as Record<TextSetId, TextSetResult>;
  let formalWords: string[] = [];
  for (const set of TEXT_SETS) {
    const result = await evaluateTextFile(engine, set.file);
    if (set.id === "formal") formalWords = result.words;
    texts[set.id] = { textWords: result.textWords, falsePositives: result.falsePositives };
  }

  let caught = 0;
  let correctAccepted = 0;
  let top1 = 0;
  let top5 = 0;
  const timings: number[] = [];
  const rejectedCorrect: string[] = [];
  const acceptedMisspelling: string[] = [];

  for (const [wrong, right] of pairs) {
    if (engine.correct(right)) correctAccepted++;
    else rejectedCorrect.push(right);

    if (engine.correct(wrong)) {
      acceptedMisspelling.push(wrong);
      continue;
    }
    caught++;
    const started = performance.now();
    // Compare normalized: the raw dictionary suggests precomposed ড় ঢ় য়, which still render correctly.
    const suggestions = engine.suggest(wrong).map(normalize);
    timings.push(performance.now() - started);
    const target = normalize(right);
    if (suggestions[0] === target) top1++;
    if (suggestions.slice(0, 5).includes(target)) top5++;
  }
  timings.sort((a, b) => a - b);

  const repeats = 200;
  const started = performance.now();
  for (let i = 0; i < repeats; i++) for (const w of formalWords) engine.correct(w);
  const checkMicrosPerWord = ((performance.now() - started) * 1000) / (repeats * formalWords.length);

  return {
    loadMs,
    heapMb,
    pairs: pairs.length,
    caught: caught / pairs.length,
    correctAccepted: correctAccepted / pairs.length,
    top1: top1 / pairs.length,
    top5: top5 / pairs.length,
    suggestMedianMs: percentile(timings, 0.5),
    suggestP95Ms: percentile(timings, 0.95),
    texts,
    checkMicrosPerWord,
    misses: { rejectedCorrect, acceptedMisspelling },
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

const reports = { source: await evaluate("source"), built: await evaluate("built") };
const { source, built } = reports;

const rows: [string, (r: Report) => string][] = [
  [`Correct spelling accepted (${built.pairs} pairs)`, (r) => pct(r.correctAccepted)],
  ["Misspelling caught", (r) => pct(r.caught)],
  ["Right fix is the first suggestion", (r) => pct(r.top1)],
  ["Right fix in the top 5", (r) => pct(r.top5)],
  ...TEXT_SETS.map((set): [string, (r: Report) => string] => [
    `False positives on ${set.label} (${built.texts[set.id].textWords} words)`,
    (r) => {
      const text = r.texts[set.id];
      return `${pct(text.falsePositives.length / text.textWords)} (${text.falsePositives.length})`;
    },
  ]),
  ["Dictionary load", (r) => `${(r.loadMs / 1000).toFixed(1)} s`],
  ["Heap after load", (r) => (r.heapMb === null ? "n/a (run with --expose-gc)" : `${Math.round(r.heapMb)} MB`)],
  ["Check, per word", (r) => `${r.checkMicrosPerWord.toFixed(1)} µs`],
  ["Suggest, median / p95", (r) => `${r.suggestMedianMs.toFixed(0)} / ${r.suggestP95Ms.toFixed(0)} ms`],
];

console.log(`Node ${process.version}, ${new Date().toISOString().slice(0, 10)}\n`);
console.log("| Metric | Source dictionary, raw input | Built dictionary, Rust engine |");
console.log("|---|---|---|");
for (const [label, f] of rows) console.log(`| ${label} | ${f(source)} | ${f(built)} |`);

for (const set of TEXT_SETS) {
  const words = [...new Set(built.texts[set.id].falsePositives)];
  console.log(`\nFalse positives on ${set.label} (built): ${words.join(" ") || "none"}`);
}
if (values.verbose) {
  for (const set of TEXT_SETS) {
    const words = built.texts[set.id].falsePositives;
    console.log(`\nFalse positives on ${set.label} (built, ${words.length}):`);
    console.log(falsePositiveCounts(words));
  }
  console.log(`\nCorrect words rejected (built, ${built.misses.rejectedCorrect.length}):`);
  console.log(built.misses.rejectedCorrect.join(" "));
  console.log(`\nMisspellings accepted (built, ${built.misses.acceptedMisspelling.length}):`);
  console.log(built.misses.acceptedMisspelling.join(" "));
}
