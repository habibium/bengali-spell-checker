// Usage: tsx scripts/build-dictionary.ts [--out <dir>]... [--verbose]
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { normalize } from "../src/normalize.ts";
import { buildDictionary } from "./dictionary.ts";

const packageDir = resolve(import.meta.dirname, "..");
const sourceDir = resolve(packageDir, "../../dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01");
const LICENSE_FILES = ["COPYING", "Copyright", "README-bn_BD.txt"];

const { values } = parseArgs({
  options: {
    out: { type: "string", multiple: true },
    verbose: { type: "boolean", default: false },
  },
});
// The crate copy is committed so `cargo publish` can embed it; CI fails when it drifts from this build.
const defaultOutDirs = [
  join(packageDir, "dictionary"),
  resolve(packageDir, "../../crates/bengali-spell-checker/dictionary"),
];
const outDirs = (values.out?.length ? values.out : defaultOutDirs).map((d) => resolve(d));

const WORD_LISTS = ["additions.txt", "wiki-standard.txt", "names.txt", "loanwords.txt"];
const freqRaw = await readFile(join(packageDir, "data/word-frequency.tsv"), "utf8");
const freqBody = `${freqRaw
  .split("\n")
  .filter((line) => line.length > 0 && !line.startsWith("#"))
  .join("\n")}\n`;

const [aff, dic, additions, wikiStandard, names, loanwords, variants, removals, compounds] = await Promise.all([
  readFile(join(sourceDir, "bn_BD.aff"), "utf8"),
  readFile(join(sourceDir, "bn_BD.dic"), "utf8"),
  ...WORD_LISTS.map((name) => readFile(join(packageDir, "data", name), "utf8")),
  readFile(join(packageDir, "data/variants.txt"), "utf8"),
  readFile(join(packageDir, "data/removals.txt"), "utf8"),
  readFile(join(packageDir, "data/compound-heads.txt"), "utf8"),
]);
// variants.txt lines are "variant<TAB>standard"; only the variant is a dictionary word.
const extraWords = [additions, wikiStandard, names, loanwords, variants.replace(/\t.*$/gm, "")].join("\n");
const result = buildDictionary(aff, dic, extraWords, removals, freqRaw);
const variantsBody = variants.endsWith("\n") ? variants : `${variants}\n`;
// A token that is also an ordinary word must not be penalized as a name.
const ordinary = new Set<string>([
  ...dicStems(dic),
  ...wordTokens(additions),
  ...wordTokens(wikiStandard),
  ...wordTokens(loanwords),
  ...variantTokens(variants),
]);
const nameTokens = [...new Set(wordTokens(names).filter((word) => !ordinary.has(word)))].sort();
const namesBody = nameTokens.length === 0 ? "" : `${nameTokens.join("\n")}\n`;
const compoundTokens = [...new Set(wordTokens(compounds))].sort();
const compoundsBody = compoundTokens.length === 0 ? "" : `${compoundTokens.join("\n")}\n`;

for (const dir of outDirs) {
  await mkdir(dir, { recursive: true });
  await Promise.all([
    writeFile(join(dir, "bn_BD.aff"), result.aff),
    writeFile(join(dir, "bn_BD.dic"), result.dic),
    writeFile(join(dir, "bn_BD.freq"), freqBody),
    writeFile(join(dir, "bn_BD.variants"), variantsBody),
    writeFile(join(dir, "bn_BD.removals"), result.removals),
    writeFile(join(dir, "bn_BD.names"), namesBody),
    writeFile(join(dir, "bn_BD.compounds"), compoundsBody),
    ...LICENSE_FILES.map((f) => copyFile(join(sourceDir, f), join(dir, f))),
  ]);
}

const s = result.stats;
console.log(
  [
    `dictionary: ${s.entriesIn} entries -> ${s.entriesOut}` +
      ` (${s.duplicatesMerged} duplicates merged, ${s.rejected.length} rejected, ${s.unknownFlagsDropped} unknown flags dropped)`,
    `affixes: ${s.affixRulesIn} rules -> ${s.affixRulesOut}; merged groups: ${s.affixGroupsMerged.join(", ") || "none"};` +
      ` PFX flags renamed: ${JSON.stringify(s.flagAliases)}`,
    `REP: ${s.repIn} -> ${s.repOut}`,
    `noun flags: plural ${s.nounPluralFlagsAdded}, case ${s.nounCaseFlagsAdded} (${s.nounCaseFromFrequency} from frequency)`,
    `verb class stems flagged: ${s.verbClassStems}`,
    `ী suffix dropped (stem+ি more frequent): ${s.longISuffixDropped}`,
    `names: ${nameTokens.length}`,
    `compounds: ${compoundTokens.length}`,
    `written to: ${outDirs.join(", ")}`,
  ].join("\n"),
);
if (values.verbose) console.log("rejected entries:\n" + s.rejected.map((l) => `  ${JSON.stringify(l)}`).join("\n"));

function contentLines(text: string): string[] {
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

function tokenOf(text: string): string {
  const slash = text.indexOf("/");
  return normalize((slash < 0 ? text : text.slice(0, slash)).trim());
}

function wordTokens(text: string): string[] {
  return contentLines(text).map(tokenOf).filter((word) => word.length > 0);
}

function dicStems(text: string): string[] {
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map(tokenOf)
    .filter((word) => word.length > 0);
}

function variantTokens(text: string): string[] {
  const out: string[] = [];
  for (const line of contentLines(text)) {
    const tab = line.indexOf("\t");
    const left = tokenOf(tab < 0 ? line : line.slice(0, tab));
    const right = tokenOf(tab < 0 ? "" : line.slice(tab + 1));
    if (left) out.push(left);
    if (right) out.push(right);
  }
  return out;
}
