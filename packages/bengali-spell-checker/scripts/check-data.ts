// Usage: tsx scripts/check-data.ts
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createSpellChecker } from "../src/node.ts";
import { normalize } from "../src/normalize.ts";
import { buildDictionary, isDictionaryWord } from "./dictionary.ts";

const packageDir = resolve(import.meta.dirname, "..");
const dataDir = resolve(packageDir, "data");
const sourceDir = resolve(packageDir, "../../dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01");

const errors: string[] = [];

function problem(message: string) {
  errors.push(message);
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, "");
}

function surface(file: string, line: number, word: string): string | undefined {
  if (!word) {
    problem(`${file}:${line}: empty word`);
    return undefined;
  }
  const fixed = normalize(word);
  if (fixed !== word) {
    problem(`${file}:${line}: not NFC or contains a joiner. Fixed form: ${fixed}`);
  }
  if (!isDictionaryWord(fixed)) {
    problem(`${file}:${line}: invalid word ${JSON.stringify(word)}`);
    return undefined;
  }
  return fixed;
}

interface Located {
  file: string;
  line: number;
  word: string;
}

function parseWordFile(file: string, text: string): Located[] {
  const out: Located[] = [];
  for (const [index, raw] of stripBom(text).split(/\r?\n/).entries()) {
    const lineNo = index + 1;
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let word = line;
    if (line.includes("/")) {
      const slash = line.indexOf("/");
      word = line.slice(0, slash);
      const flag = line.slice(slash + 1);
      if (!word || flag !== "noun") {
        problem(`${file}:${lineNo}: expected \`word\` or \`word/noun\``);
        continue;
      }
    }
    const normalized = surface(file, lineNo, word);
    if (!normalized) continue;
    out.push({ file, line: lineNo, word: normalized });
  }
  return out;
}

interface VariantRow {
  line: number;
  variant: string;
  standard: string;
}

// A line whose two sides match marks a standard word that begins with a variant (দেয়াল, দেয়া).
const standardLines: { line: number; word: string }[] = [];

function parseVariants(text: string): VariantRow[] {
  const file = "variants.txt";
  const out: VariantRow[] = [];
  for (const [index, raw] of stripBom(text).split(/\r?\n/).entries()) {
    const lineNo = index + 1;
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const tab = line.indexOf("\t");
    if (tab < 0 || line.indexOf("\t", tab + 1) >= 0) {
      problem(`${file}:${lineNo}: expected variant<TAB>standard`);
      continue;
    }
    let left = line.slice(0, tab).trim();
    const right = line.slice(tab + 1).trim();
    if (left.includes("/")) {
      const slash = left.indexOf("/");
      const flag = left.slice(slash + 1);
      left = left.slice(0, slash);
      if (!left || flag !== "noun") {
        problem(`${file}:${lineNo}: expected variant<TAB>standard`);
        continue;
      }
    }
    if (right.includes("/") || right.includes(" ") || right.includes("\t")) {
      problem(`${file}:${lineNo}: expected variant<TAB>standard`);
      continue;
    }
    const variant = surface(file, lineNo, left);
    const standard = surface(file, lineNo, right);
    if (!variant || !standard) continue;
    if (variant === standard) {
      standardLines.push({ line: lineNo, word: variant });
      continue;
    }
    out.push({ line: lineNo, variant, standard });
  }
  return out;
}

interface Removal {
  line: number;
  word: string;
  stem: boolean;
}

function parseRemovals(text: string): Removal[] {
  const file = "removals.txt";
  const out: Removal[] = [];
  for (const [index, raw] of stripBom(text).split(/\r?\n/).entries()) {
    const lineNo = index + 1;
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let word = line;
    let stem = false;
    if (line.endsWith("/stem")) {
      word = line.slice(0, -"/stem".length);
      stem = true;
    }
    if (!word || word.includes("/")) {
      problem(`${file}:${lineNo}: expected \`word\` or \`word/stem\``);
      continue;
    }
    const normalized = surface(file, lineNo, word);
    if (!normalized) continue;
    out.push({ line: lineNo, word: normalized, stem });
  }
  return out;
}

function checkFrequency(text: string) {
  const file = "word-frequency.tsv";
  const seen = new Map<string, number>();
  for (const [index, raw] of stripBom(text).split(/\r?\n/).entries()) {
    const lineNo = index + 1;
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const tab = line.indexOf("\t");
    if (tab < 0 || line.indexOf("\t", tab + 1) >= 0) {
      problem(`${file}:${lineNo}: expected word<TAB>count`);
      continue;
    }
    const word = line.slice(0, tab);
    const count = line.slice(tab + 1);
    if (!/^[1-9][0-9]*$/.test(count)) {
      problem(`${file}:${lineNo}: count must be a positive integer`);
    }
    const normalized = surface(file, lineNo, word);
    if (!normalized) continue;
    const previous = seen.get(normalized);
    if (previous !== undefined) {
      problem(`${file}:${lineNo}: duplicate of ${file}:${previous} (${normalized})`);
    } else {
      seen.set(normalized, lineNo);
    }
  }
}

function claim(seen: Map<string, string>, word: string, loc: string) {
  const previous = seen.get(word);
  if (previous) problem(`${loc}: duplicate of ${previous} (${word})`);
  else seen.set(word, loc);
}

const [additionsText, wikiText, namesText, loanwordsText, variantsText, removalsText, freqText, aff, dic] =
  await Promise.all([
    readFile(resolve(dataDir, "additions.txt"), "utf8"),
    readFile(resolve(dataDir, "wiki-standard.txt"), "utf8"),
    readFile(resolve(dataDir, "names.txt"), "utf8"),
    readFile(resolve(dataDir, "loanwords.txt"), "utf8"),
    readFile(resolve(dataDir, "variants.txt"), "utf8"),
    readFile(resolve(dataDir, "removals.txt"), "utf8"),
    readFile(resolve(dataDir, "word-frequency.tsv"), "utf8"),
    readFile(resolve(sourceDir, "bn_BD.aff"), "utf8"),
    readFile(resolve(sourceDir, "bn_BD.dic"), "utf8"),
  ]);

const additions = parseWordFile("additions.txt", additionsText);
const wiki = parseWordFile("wiki-standard.txt", wikiText);
const names = parseWordFile("names.txt", namesText);
const loanwords = parseWordFile("loanwords.txt", loanwordsText);
const variants = parseVariants(variantsText);
const removals = parseRemovals(removalsText);
checkFrequency(freqText);

const added = new Map<string, string>();
for (const entry of [...additions, ...wiki, ...names, ...loanwords]) {
  claim(added, entry.word, `${entry.file}:${entry.line}`);
}
for (const row of variants) {
  claim(added, row.variant, `variants.txt:${row.line}`);
}
for (const { line, word } of standardLines) {
  if (!variants.some((row) => word.startsWith(row.variant))) {
    problem(`variants.txt:${line}: ${word} does not begin with a listed variant`);
  }
}
for (const removal of removals) {
  const loc = added.get(removal.word);
  // `word/stem` plus a list entry resets the word to the list's flags.
  if (loc && !removal.stem) problem(`removals.txt:${removal.line}: ${removal.word} is also in ${loc}`);
  const previous = removals.find((other) => other.word === removal.word && other.line < removal.line);
  if (previous) {
    problem(`removals.txt:${removal.line}: duplicate of removals.txt:${previous.line} (${removal.word})`);
  }
}

if (errors.length === 0) {
  const extraWords = [additionsText, wikiText, namesText, loanwordsText, variantsText.replace(/\t.*$/gm, "")].join(
    "\n",
  );
  let built: ReturnType<typeof buildDictionary>;
  try {
    built = buildDictionary(aff, dic, extraWords, removalsText, freqText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    problem(`dictionary build failed: ${message}`);
    built = undefined as unknown as ReturnType<typeof buildDictionary>;
  }
  if (errors.length === 0) {
    const checker = await createSpellChecker({
      aff: built.aff,
      dic: built.dic,
      variants: variantsText,
      removals: built.removals,
    }, { strict: false });
    for (const entry of [...additions, ...wiki, ...names, ...loanwords]) {
      if (!checker.correct(entry.word)) problem(`${entry.file}:${entry.line}: not accepted: ${entry.word}`);
    }
    for (const row of variants) {
      if (!checker.correct(row.variant)) problem(`variants.txt:${row.line}: not accepted: ${row.variant}`);
      if (!checker.correct(row.standard)) {
        problem(`variants.txt:${row.line}: standard form not accepted: ${row.standard}`);
      }
    }
    checker.setStrict(true);
    for (const { line, word } of standardLines) {
      if (!checker.correct(word)) problem(`variants.txt:${line}: standard word flagged in strict mode: ${word}`);
    }
    checker.setStrict(false);
    for (const removal of removals) {
      if (added.has(removal.word)) continue;
      if (checker.correct(removal.word)) problem(`removals.txt:${removal.line}: still accepted: ${removal.word}`);
    }
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  console.error(`check:data: ${errors.length} problem${errors.length === 1 ? "" : "s"}`);
  process.exit(1);
}
console.log("check:data: ok");
