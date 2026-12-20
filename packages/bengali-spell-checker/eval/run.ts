// Usage: node --expose-gc --import tsx eval/run.ts [--verbose]
import nspell from "nspell";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createSpellChecker, normalize, tokenize, type SpellChecker } from "../src/index.ts";

interface Engine {
  correct(word: string): boolean;
  suggest(word: string): string[];
}

interface TextSetResult {
  textWords: number;
  falsePositives: string[];
}

interface TypoScore {
  pairs: number;
  caught: number;
  top1: number;
  top5: number;
  suggestMedianMs: number;
  suggestP95Ms: number;
  rejectedCorrect: string[];
  acceptedMisspelling: string[];
  notFirst: string[];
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
  /** Same engine as another column, so load and heap are not measured again. */
  omitLoad?: boolean;
}

const packageDir = resolve(import.meta.dirname, "..");
const SOURCE_DIR = resolve(packageDir, "../../dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01");
const BUILT_DIR = join(packageDir, "dictionary");
const PAIRS_FILE = join(packageDir, "complex-words.txt");
const WIKI_FILE = join(import.meta.dirname, "data/wiki-typos.tsv");
const TEXT_SETS = [
  { id: "formal", label: "formal text", file: join(import.meta.dirname, "data/correct-text.txt") },
  { id: "informal", label: "informal text", file: join(import.meta.dirname, "data/informal-text.txt") },
  { id: "science", label: "science text", file: join(import.meta.dirname, "data/science-text.txt") },
] as const;

type TextSetId = (typeof TEXT_SETS)[number]["id"];

const { values } = parseArgs({ options: { verbose: { type: "boolean", default: false } } });

const gc = (globalThis as { gc?: () => void }).gc;

const variantPairs = (await readFile(join(BUILT_DIR, "bn_BD.variants"), "utf8"))
  .split("\n")
  .filter((line) => line.includes("\t") && !line.startsWith("#"))
  .map((line) => line.split("\t").map((part) => normalize(part.split("/")[0])) as [string, string])
  .sort((a, b) => b[0].length - a[0].length);

// Suggestions offer the Academy form of a listed variant, so it is also a right fix.
function rightFixes(right: string): string[] {
  const target = normalize(right);
  const hit = variantPairs.find(([variant]) => target.startsWith(variant));
  return hit ? [target, hit[1] + target.slice(hit[0].length)] : [target];
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

async function readDictionary(dir: string) {
  const [aff, dic, freq, variants, removals, names, compounds] = await Promise.all([
    readFile(join(dir, "bn_BD.aff"), "utf8"),
    readFile(join(dir, "bn_BD.dic"), "utf8"),
    readOptional(join(dir, "bn_BD.freq")),
    readOptional(join(dir, "bn_BD.variants")),
    readOptional(join(dir, "bn_BD.removals")),
    readOptional(join(dir, "bn_BD.names")),
    readOptional(join(dir, "bn_BD.compounds")),
  ]);
  return { aff, dic, freq, variants, removals, names, compounds };
}

function asEngine(checker: SpellChecker): Engine {
  return { correct: (word) => checker.correct(word), suggest: (word) => checker.suggest(word, 10) };
}

async function loadEngine(kind: "source" | "built") {
  const data = await readDictionary(kind === "source" ? SOURCE_DIR : BUILT_DIR);
  gc?.();
  const heapBefore = process.memoryUsage().heapUsed;
  const started = performance.now();
  let engine: Engine;
  let checker: SpellChecker | undefined;
  if (kind === "source") {
    // The dictionary as shipped, queried the way the old web app did: no normalization.
    const raw = nspell(data.aff, data.dic);
    engine = { correct: (w) => raw.correct(w), suggest: (w) => raw.suggest(w) };
  } else {
    checker = await createSpellChecker(data, { strict: false });
    engine = asEngine(checker);
  }
  const loadMs = performance.now() - started;
  gc?.();
  const heapMb = gc ? (process.memoryUsage().heapUsed - heapBefore) / 1e6 : null;
  return { engine, loadMs, heapMb, checker };
}

type WikiHalf = "training" | "held-out";

// Fixed split of the Wikipedia pairs: SHA-256 of `misspelling<TAB>correction`, even first byte = training.
function wikiHalf([wrong, right]: [string, string]): WikiHalf {
  return createHash("sha256").update(`${wrong}\t${right}`).digest()[0] % 2 === 0 ? "training" : "held-out";
}

async function readTypos(): Promise<[string, string][]> {
  const pairs: [string, string][] = [];
  for (const line of (await readFile(WIKI_FILE, "utf8")).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const [wrong, right] = trimmed.split("\t");
    const misspelling = wrong?.trim() ?? "";
    const correction = right?.trim() ?? "";
    if (!misspelling || !correction || misspelling.includes(" ") || correction.includes(" ")) continue;
    pairs.push([misspelling, correction]);
  }
  const unique = new Map(pairs.map((pair) => [pair.join("\t"), pair]));
  return [...unique.values()];
}

function scoreTypos(engine: Engine, pairs: [string, string][]): TypoScore {
  let caught = 0;
  let top1 = 0;
  let top5 = 0;
  const timings: number[] = [];
  const rejectedCorrect: string[] = [];
  const acceptedMisspelling: string[] = [];
  const notFirst: string[] = [];
  for (const [wrong, right] of pairs) {
    const fixes = rightFixes(right);
    if (!engine.correct(right)) rejectedCorrect.push(right);
    if (engine.correct(wrong)) {
      acceptedMisspelling.push(wrong);
      continue;
    }
    caught++;
    const started = performance.now();
    const suggestions = engine.suggest(wrong).map(normalize);
    timings.push(performance.now() - started);
    if (fixes.includes(suggestions[0])) top1++;
    else notFirst.push(`${wrong} → ${right} (got ${suggestions[0] ?? "—"})`);
    if (suggestions.slice(0, 5).some((word) => fixes.includes(word))) top5++;
  }
  timings.sort((a, b) => a - b);
  return {
    pairs: pairs.length,
    caught,
    top1,
    top5,
    suggestMedianMs: timings.length === 0 ? 0 : percentile(timings, 0.5),
    suggestP95Ms: timings.length === 0 ? 0 : percentile(timings, 0.95),
    rejectedCorrect,
    acceptedMisspelling,
    notFirst,
  };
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

async function score(engine: Engine, loadMs: number, heapMb: number | null, omitLoad = false): Promise<Report> {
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
    const fixes = rightFixes(right);
    if (fixes.includes(suggestions[0])) top1++;
    if (suggestions.slice(0, 5).some((word) => fixes.includes(word))) top5++;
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
    omitLoad,
  };
}

async function evaluate(kind: "source" | "built"): Promise<{ report: Report; checker?: SpellChecker }> {
  const loaded = await loadEngine(kind);
  return { report: await score(loaded.engine, loaded.loadMs, loaded.heapMb), checker: loaded.checker };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

const sourceRun = await evaluate("source");
const builtRun = await evaluate("built");
if (!builtRun.checker) throw new Error("built checker missing");
const wikiPairs = await readTypos();
if (wikiPairs.length === 0) throw new Error("wiki typos produced no pairs");
const HALVES: WikiHalf[] = ["training", "held-out"];
const halfPairs = (half: WikiHalf) => wikiPairs.filter((pair) => wikiHalf(pair) === half);
const wikiDefault = scoreTypos(asEngine(builtRun.checker), wikiPairs);
const halvesDefault = HALVES.map((half) => scoreTypos(asEngine(builtRun.checker!), halfPairs(half)));
builtRun.checker.setStrict(true);
const strictReport = await score(asEngine(builtRun.checker), 0, null, true);
const wikiStrict = scoreTypos(asEngine(builtRun.checker), wikiPairs);
const halvesStrict = HALVES.map((half) => scoreTypos(asEngine(builtRun.checker!), halfPairs(half)));
const source = sourceRun.report;
const built = builtRun.report;
const strict = strictReport;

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
  ["Dictionary load", (r) => (r.omitLoad ? "—" : `${(r.loadMs / 1000).toFixed(1)} s`)],
  [
    "Heap after load",
    (r) => (r.omitLoad ? "—" : r.heapMb === null ? "n/a (run with --expose-gc)" : `${Math.round(r.heapMb)} MB`),
  ],
  ["Check, per word", (r) => `${r.checkMicrosPerWord.toFixed(1)} µs`],
  ["Suggest, median / p95", (r) => `${r.suggestMedianMs.toFixed(0)} / ${r.suggestP95Ms.toFixed(0)} ms`],
];

console.log(`Node ${process.version}, ${new Date().toISOString().slice(0, 10)}\n`);
console.log("| Metric | Source dictionary, raw input | Built dictionary, Rust engine | Built dictionary, strict |");
console.log("|---|---|---|---|");
for (const [label, f] of rows) console.log(`| ${label} | ${f(source)} | ${f(built)} | ${f(strict)} |`);

const wikiRatio = (count: number, total: number) => (total === 0 ? "n/a" : pct(count / total));
const wikiRows: [string, (score: TypoScore) => string][] = [
  ["Misspelling caught", (score) => pct(score.caught / score.pairs)],
  ["Right fix is the first suggestion", (score) => pct(score.top1 / score.pairs)],
  ["Right fix in the top 5", (score) => pct(score.top5 / score.pairs)],
  ["Right fix is the first suggestion, among caught", (score) => wikiRatio(score.top1, score.caught)],
  ["Right fix in the top 5, among caught", (score) => wikiRatio(score.top5, score.caught)],
  ["Suggest, median / p95", (score) => `${score.suggestMedianMs.toFixed(0)} / ${score.suggestP95Ms.toFixed(0)} ms`],
];
console.log(`\nReal typos (Wikipedia), ${wikiDefault.pairs} pairs`);
console.log("| Metric | Non-strict | Strict |");
console.log("|---|---|---|");
for (const [label, f] of wikiRows) console.log(`| ${label} | ${f(wikiDefault)} | ${f(wikiStrict)} |`);

console.log(`\nReal typos by half (${HALVES.map((half, i) => `${half} ${halvesDefault[i].pairs}`).join(", ")} pairs)`);
console.log("| Metric | Training, non-strict | Training, strict | Held-out, non-strict | Held-out, strict |");
console.log("|---|---|---|---|---|");
for (const [label, f] of wikiRows.slice(0, 3)) {
  const cells = HALVES.flatMap((_, i) => [f(halvesDefault[i]), f(halvesStrict[i])]);
  console.log(`| ${label} | ${cells.join(" | ")} |`);
}

for (const [name, report] of [
  ["built", built],
  ["strict", strict],
] as const) {
  for (const set of TEXT_SETS) {
    const words = [...new Set(report.texts[set.id].falsePositives)];
    console.log(`\nFalse positives on ${set.label} (${name}): ${words.join(" ") || "none"}`);
  }
}
if (values.verbose) {
  for (const [name, report] of [
    ["built", built],
    ["strict", strict],
  ] as const) {
    for (const set of TEXT_SETS) {
      const words = report.texts[set.id].falsePositives;
      console.log(`\nFalse positives on ${set.label} (${name}, ${words.length}):`);
      console.log(falsePositiveCounts(words));
    }
    console.log(`\nCorrect words rejected (${name}, ${report.misses.rejectedCorrect.length}):`);
    console.log(report.misses.rejectedCorrect.join(" "));
    console.log(`\nMisspellings accepted (${name}, ${report.misses.acceptedMisspelling.length}):`);
    console.log(report.misses.acceptedMisspelling.join(" "));
  }
  for (const [name, score] of [
    ["non-strict", wikiDefault],
    ["strict", wikiStrict],
  ] as const) {
    console.log(`\nCorrect words rejected (Wikipedia, ${name}, ${score.rejectedCorrect.length}):`);
    console.log(score.rejectedCorrect.join(" "));
    console.log(`\nMisspellings accepted (Wikipedia, ${name}, ${score.acceptedMisspelling.length}):`);
    console.log(score.acceptedMisspelling.join(" "));
    HALVES.forEach((half, i) => {
      const accepted = (name === "non-strict" ? halvesDefault : halvesStrict)[i].acceptedMisspelling;
      console.log(`\nMisspellings accepted (Wikipedia ${half}, ${name}, ${accepted.length}):`);
      console.log(accepted.join(" "));
    });
    console.log(`\nRight fix not first (Wikipedia, ${name}, ${score.notFirst.length}):`);
    console.log(score.notFirst.join("\n"));
  }
}
