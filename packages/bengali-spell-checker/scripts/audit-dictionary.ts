// Usage: tsx scripts/audit-dictionary.ts --out <dir>
// Ranks accepted stems (and affix-derived forms) that have a much more
// frequent confusion neighbour in data/word-frequency.tsv.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createSpellChecker } from "../src/node.ts";
import { buildDictionary, isDictionaryWord } from "./dictionary.ts";
import { normalize } from "../src/normalize.ts";

const EDIT_CLASSES = [
  "i-ii",
  "u-uu",
  "n-nn",
  "sh-ss-s",
  "j-y",
  "anusvara-nga",
  "anusvara-k",
  "anusvara-g",
  "t-khandata",
  "visarga",
  "ba-phala",
  "ya-phala",
  "ra-phala",
  "chandrabindu",
  "rra",
  "rha",
  "ksha-kha",
  "tt-tth",
  "d-dh",
  "o-kar",
  "i-sign",
  "kk-kba",
  "nukta-letter",
  "deletion",
] as const;

type EditClass = (typeof EDIT_CLASSES)[number];

const NUKTA = "\u09BC";
const HASANT = "\u09CD";
const CONSONANTS = new Set([..."কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহ"]);
const VOWEL_SIGNS = new Set([..."ািীুূৃেৈোৌ"]);
const INDEPENDENT_VOWELS = new Set([..."অআইঈউঊঋএঐওঔ"]);
const SH_CLASS = ["শ", "ষ", "স"];
const SWAPS: readonly [string, string, EditClass][] = [
  ["ি", "ী", "i-ii"],
  ["ু", "ূ", "u-uu"],
  ["ন", "ণ", "n-nn"],
  ["জ", "য", "j-y"],
  ["ট", "ঠ", "tt-tth"],
  ["দ", "ধ", "d-dh"],
  ["ং", "ঙ", "anusvara-nga"],
];

// word-frequency.tsv keeps accepted types down to a count of about 7.
// A missing word is stored as 0, meaning "under that floor", not a counted zero.
const RATIO = 5;
const RATIO_MIN = 20;
const ZERO_MIN = 50;

interface Edit {
  word: string;
  edit: EditClass;
}

interface Candidate {
  word: string;
  freq: number;
  edit: EditClass;
}

interface Hit {
  word: string;
  freq: number;
  edit: EditClass;
  score: number;
}

interface Rule {
  type: "SFX" | "PFX";
  flag: string;
  cross: boolean;
  strip: string;
  add: string;
  cont: string;
  circumfix: boolean;
  always: boolean;
  width: number;
  pattern: string;
}

interface Suspect {
  suspect: string;
  correct: string;
  suspectFreq: number;
  correctFreq: number;
  origin: string;
  edit: EditClass;
  score: number;
}

interface Derived {
  form: string;
  stem: string;
  flags: string;
  flag: string;
  note: string;
  affixes: number;
  hit: Hit;
}

const packageDir = resolve(import.meta.dirname, "..");
const sourceDir = resolve(packageDir, "../../dictionaries/bn_BD.Jacob-Thomas.02-08-2022.v0.01");

const { values } = parseArgs({
  options: { out: { type: "string" } },
});
const outDir = resolve(values.out ?? join(packageDir, "dictionary", "audit"));

function chars(text: string): string[] {
  return [...text];
}

function splice(cs: string[], start: number, remove: number, insert: readonly string[]): string {
  return cs.slice(0, start).concat(insert, cs.slice(start + remove)).join("");
}

function consonantEnd(cs: string[], index: number): number {
  if (!CONSONANTS.has(cs[index] ?? "")) return -1;
  const base = cs[index];
  if (cs[index + 1] === NUKTA && (base === "ড" || base === "ঢ" || base === "য")) return index + 2;
  return index + 1;
}

function qualifies(suspectFreq: number, correctFreq: number): boolean {
  if (correctFreq < suspectFreq) return false;
  if (suspectFreq === 0) return correctFreq >= ZERO_MIN;
  return correctFreq >= RATIO_MIN && correctFreq >= suspectFreq * RATIO;
}

function scoreOf(suspectFreq: number, correctFreq: number): number {
  return correctFreq / (suspectFreq + 1);
}

// Generic one-character deletions of function words outrank real spelling pairs
// if the only key is raw frequency. Orthographic classes sort ahead of those.
function tierOf(edit: EditClass, correct: string): number {
  if ([...correct].length <= 2) return 3;
  if (edit === "ba-phala" || edit === "ya-phala" || edit === "ra-phala") return 1;
  if (edit === "deletion") return [...correct].length <= 3 ? 3 : 2;
  return 0;
}

function better(next: Hit, prev: Hit): boolean {
  const tier = tierOf(next.edit, next.word) - tierOf(prev.edit, prev.word);
  if (tier !== 0) return tier < 0;
  if (next.score !== prev.score) return next.score > prev.score;
  if (next.freq !== prev.freq) return next.freq > prev.freq;
  return next.word < prev.word;
}

function edits(word: string): Edit[] {
  const cs = chars(word);
  const out: Edit[] = [];
  const seen = new Set<string>();
  const add = (next: string, edit: EditClass) => {
    if (!next || next === word || seen.has(next) || !isDictionaryWord(next)) return;
    seen.add(next);
    out.push({ word: next, edit });
  };

  for (let i = 0; i < cs.length; i++) {
    const ch = cs[i];
    for (const [a, b, edit] of SWAPS) {
      if (ch === a) add(splice(cs, i, 1, [b]), edit);
      else if (ch === b) add(splice(cs, i, 1, [a]), edit);
    }
    if (SH_CLASS.includes(ch)) {
      for (const other of SH_CLASS) if (other !== ch) add(splice(cs, i, 1, [other]), "sh-ss-s");
    }
    if (ch === "ং" && cs[i + 1] === "ক") add(splice(cs, i, 2, ["ঙ", HASANT, "ক"]), "anusvara-k");
    if (ch === "ঙ" && cs[i + 1] === HASANT && cs[i + 2] === "ক") add(splice(cs, i, 3, ["ং", "ক"]), "anusvara-k");
    if (ch === "ং" && cs[i + 1] === "গ") add(splice(cs, i, 2, ["ঙ", HASANT, "গ"]), "anusvara-g");
    if (ch === "ঙ" && cs[i + 1] === HASANT && cs[i + 2] === "গ") add(splice(cs, i, 3, ["ং", "গ"]), "anusvara-g");
    if (ch === HASANT && cs[i + 1] === "ক") add(splice(cs, i, 2, [HASANT, "ব"]), "kk-kba");
    if (ch === HASANT && cs[i + 1] === "ব") add(splice(cs, i, 2, [HASANT, "ক"]), "kk-kba");
    if (ch === "ক" && cs[i + 1] === HASANT && cs[i + 2] === "ষ") add(splice(cs, i, 3, ["খ"]), "ksha-kha");
    if (ch === "খ") add(splice(cs, i, 1, ["ক", HASANT, "ষ"]), "ksha-kha");
    if (ch === "ড" && cs[i + 1] === NUKTA) add(splice(cs, i, 2, ["র"]), "rra");
    if (ch === "র") add(splice(cs, i, 1, ["ড", NUKTA]), "rra");
    if (ch === "ঢ" && cs[i + 1] === NUKTA) add(splice(cs, i, 2, ["ঢ"]), "rha");
    if (ch === "ঢ" && cs[i + 1] !== NUKTA) add(splice(cs, i, 1, ["ঢ", NUKTA]), "rha");
    if (ch === "ঃ") add(splice(cs, i, 1, []), "visarga");
    if (ch === "ঁ") add(splice(cs, i, 1, []), "chandrabindu");
    if (ch === "ো") add(splice(cs, i, 1, []), "o-kar");
    if (ch === "ি") add(splice(cs, i, 1, []), "i-sign");

    const end = consonantEnd(cs, i);
    if (end < 0) continue;
    const next = cs[end];
    if (next === HASANT && (cs[end + 1] === "ব" || cs[end + 1] === "য" || cs[end + 1] === "র")) {
      const phala = cs[end + 1];
      const edit: EditClass = phala === "ব" ? "ba-phala" : phala === "য" ? "ya-phala" : "ra-phala";
      add(splice(cs, end, 2, []), edit);
    }
    if (next !== HASANT) {
      for (const [phala, edit] of [
        ["ব", "ba-phala"],
        ["য", "ya-phala"],
        ["র", "ra-phala"],
      ] as const) {
        add(splice(cs, end, 0, [HASANT, phala]), edit);
      }
    }
    if (next !== HASANT && !VOWEL_SIGNS.has(next ?? "")) {
      add(splice(cs, end, 0, ["ো"]), "o-kar");
      add(splice(cs, end, 0, ["ি"]), "i-sign");
      add(splice(cs, end, 0, ["ঁ"]), "chandrabindu");
    }
  }

  if (cs.at(-1) === "ত") add(splice(cs, cs.length - 1, 1, ["ৎ"]), "t-khandata");
  if (cs.at(-1) === "ৎ") add(splice(cs, cs.length - 1, 1, ["ত"]), "t-khandata");
  for (let i = 0; i <= cs.length; i++) add(splice(cs, i, 0, ["ঃ"]), "visarga");
  for (let i = 0; i < cs.length; i++) {
    if (!INDEPENDENT_VOWELS.has(cs[i]) && !VOWEL_SIGNS.has(cs[i])) continue;
    if (cs[i + 1] === "ঁ") continue;
    add(splice(cs, i + 1, 0, ["ঁ"]), "chandrabindu");
  }
  return out;
}

// One Bengali letter. Nukta letters are two code points after NFC; য়→উভচর needs that.
function charDeletions(word: string): Edit[] {
  const cs = chars(word);
  const out: Edit[] = [];
  const seen = new Set<string>();
  const add = (next: string, edit: EditClass) => {
    if (!next || next === word || seen.has(next) || !isDictionaryWord(next)) return;
    seen.add(next);
    out.push({ word: next, edit });
  };
  for (let i = 0; i < cs.length; i++) {
    const ch = cs[i];
    if ((ch === "য" || ch === "ড" || ch === "ঢ") && cs[i + 1] === NUKTA) add(splice(cs, i, 2, []), "nukta-letter");
    // Specific insert/delete classes already cover these code points.
    if (ch === "ঃ" || ch === "ঁ" || ch === "ো" || ch === "ি") continue;
    add(splice(cs, i, 1, []), "deletion");
  }
  return out;
}

function conditionWidth(pattern: string): number {
  const cs = chars(pattern);
  let width = 0;
  for (let i = 0; i < cs.length; i++) {
    if (cs[i] === "[") {
      const close = cs.indexOf("]", i + 1);
      if (close < 0) return width;
      i = close;
    }
    width++;
  }
  return width;
}

function patternMatches(input: string, pattern: string): boolean {
  const inn = chars(input);
  const pat = chars(pattern);
  let ii = 0;
  let pi = 0;
  while (pi < pat.length) {
    if (ii >= inn.length) return false;
    const token = pat[pi];
    if (token === ".") {
      pi++;
      ii++;
      continue;
    }
    if (token === "[") {
      let negative = false;
      pi++;
      if (pat[pi] === "^") {
        negative = true;
        pi++;
      }
      let found = false;
      for (; pi < pat.length && pat[pi] !== "]"; pi++) if (pat[pi] === inn[ii]) found = true;
      if (pat[pi] === "]") pi++;
      if (negative ? found : !found) return false;
      ii++;
      continue;
    }
    if (token !== inn[ii]) return false;
    pi++;
    ii++;
  }
  return ii === inn.length;
}

function conditionOk(word: string, rule: Rule): boolean {
  if (rule.always) return true;
  const cs = chars(word);
  if (cs.length < rule.width) return false;
  const slice = (rule.type === "SFX" ? cs.slice(-rule.width) : cs.slice(0, rule.width)).join("");
  return patternMatches(slice, rule.pattern);
}

function applyRule(word: string, rule: Rule): string | null {
  if (rule.type === "SFX") {
    if (rule.strip && !word.endsWith(rule.strip)) return null;
    if (!conditionOk(word, rule)) return null;
    const base = rule.strip ? word.slice(0, -rule.strip.length) : word;
    return base + rule.add;
  }
  if (rule.strip && !word.startsWith(rule.strip)) return null;
  if (!conditionOk(word, rule)) return null;
  const base = rule.strip ? word.slice(rule.strip.length) : word;
  return rule.add + base;
}

function parseAff(aff: string): { rules: Rule[]; circumfix: string } {
  const lines = aff.split("\n");
  let circumfix = "";
  const rules: Rule[] = [];
  for (let i = 0; i < lines.length; i++) {
    const head = lines[i].trim().split(/\s+/);
    if (head[0] === "CIRCUMFIX" && head[1]) circumfix = head[1];
    if ((head[0] !== "SFX" && head[0] !== "PFX") || head.length < 4) continue;
    const count = Number(head[3]);
    if (!Number.isInteger(count)) continue;
    const type = head[0] as "SFX" | "PFX";
    const flag = head[1];
    const cross = head[2] === "Y";
    for (let k = 0; k < count; k++) {
      const parts = lines[++i]?.trim().split(/\s+/) ?? [];
      const strip = parts[2] === "0" ? "" : (parts[2] ?? "");
      const addField = parts[3] ?? "0";
      const slash = addField.indexOf("/");
      const addRaw = slash < 0 ? addField : addField.slice(0, slash);
      const cont = slash < 0 ? "" : addField.slice(slash + 1);
      const add = addRaw === "0" ? "" : addRaw;
      const pattern = parts[4] && parts[4] !== "." ? parts[4] : "";
      rules.push({
        type,
        flag,
        cross,
        strip,
        add,
        cont,
        circumfix: false,
        always: pattern.length === 0,
        width: pattern.length === 0 ? 0 : conditionWidth(pattern),
        pattern,
      });
    }
  }
  for (const rule of rules) rule.circumfix = circumfix.length > 0 && rule.cont.includes(circumfix);
  return { rules, circumfix };
}

function parseDic(dic: string): Map<string, string> {
  const stems = new Map<string, string>();
  for (const line of dic.split("\n").slice(1)) {
    if (!line.trim() || line.startsWith("\t")) continue;
    const slash = line.indexOf("/");
    const word = normalize((slash < 0 ? line : line.slice(0, slash)).trim());
    const flags = slash < 0 ? "" : line.slice(slash + 1).split(/\s/)[0];
    if (!word) continue;
    const prev = stems.get(word);
    if (prev === undefined) stems.set(word, flags);
    else {
      let merged = prev;
      for (const flag of flags) if (!merged.includes(flag)) merged += flag;
      stems.set(word, merged);
    }
  }
  return stems;
}

function parseWordSet(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const word = normalize(line.split("/")[0]?.split("\t")[0] ?? "");
    if (word) out.add(word);
  }
  return out;
}

function parseRemovals(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const word = normalize(line.endsWith("/stem") ? line.slice(0, -"/stem".length) : line);
    if (word) out.add(word);
  }
  return out;
}

function parseFrequency(text: string): Map<string, number> {
  const freq = new Map<string, number>();
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const word = normalize(line.slice(0, tab));
    const count = Number(line.slice(tab + 1));
    if (word && Number.isSafeInteger(count) && count >= 0) freq.set(word, count);
  }
  return freq;
}

function ruleNote(rule: Rule): string {
  return `${rule.type} ${rule.flag} -${rule.strip || "0"} +${rule.add || "0"}`;
}

function mainPassHit(
  form: string,
  formFreq: number,
  index: Map<string, Candidate>,
  freq: Map<string, number>,
): Hit | null {
  let best: Hit | null = null;
  const indexed = index.get(form);
  if (indexed && qualifies(formFreq, indexed.freq)) {
    best = { word: indexed.word, freq: indexed.freq, edit: indexed.edit, score: scoreOf(formFreq, indexed.freq) };
  }
  for (const shorter of charDeletions(form)) {
    const correctFreq = freq.get(shorter.word);
    if (correctFreq === undefined || !qualifies(formFreq, correctFreq)) continue;
    const hit: Hit = {
      word: shorter.word,
      freq: correctFreq,
      edit: shorter.edit,
      score: scoreOf(formFreq, correctFreq),
    };
    if (best?.word === shorter.word) {
      if (better(hit, best)) best = hit;
      continue;
    }
    if (!best || better(hit, best)) best = hit;
  }
  return best;
}

const LIST_FILES = ["additions.txt", "wiki-standard.txt", "names.txt", "loanwords.txt"] as const;

function originOf(word: string, sourceFlags: Map<string, string>, lists: Map<string, Set<string>>): string {
  const parts: string[] = [];
  if (sourceFlags.has(word)) {
    const flags = sourceFlags.get(word) ?? "";
    parts.push(flags ? `source dic /${flags}` : "source dic");
  }
  for (const file of LIST_FILES) if (lists.get(file)?.has(word)) parts.push(file);
  if (parts.length === 0) parts.push("built dic");
  return parts.join("; ");
}

const [
  affSource,
  dicSource,
  additions,
  wikiStandard,
  names,
  loanwords,
  variantsText,
  removalsText,
  freqText,
] = await Promise.all([
  readFile(join(sourceDir, "bn_BD.aff"), "utf8"),
  readFile(join(sourceDir, "bn_BD.dic"), "utf8"),
  ...LIST_FILES.map((name) => readFile(join(packageDir, "data", name), "utf8")),
  readFile(join(packageDir, "data/variants.txt"), "utf8"),
  readFile(join(packageDir, "data/removals.txt"), "utf8"),
  readFile(join(packageDir, "data/word-frequency.tsv"), "utf8"),
]);

const extraWords = [additions, wikiStandard, names, loanwords, variantsText.replace(/\t.*$/gm, "")].join("\n");
const built = buildDictionary(affSource, dicSource, extraWords, removalsText, freqText);
const { rules } = parseAff(built.aff);
const stems = parseDic(built.dic);
const sourceFlags = parseDic(dicSource);
const lists = new Map<string, Set<string>>([
  ["additions.txt", parseWordSet(additions)],
  ["wiki-standard.txt", parseWordSet(wikiStandard)],
  ["names.txt", parseWordSet(names)],
  ["loanwords.txt", parseWordSet(loanwords)],
]);
const excluded = parseWordSet(variantsText.replace(/\t.*$/gm, ""));
for (const word of parseRemovals(removalsText)) excluded.add(word);
const freq = parseFrequency(freqText);

const checker = await createSpellChecker({ aff: built.aff, dic: built.dic, removals: built.removals });
const acceptedCorrect = new Map<string, number>();
for (const [word, count] of freq) {
  if (count < RATIO_MIN) continue;
  if (checker.correct(word)) acceptedCorrect.set(word, count);
}

const index = new Map<string, Candidate>();
for (const [word, count] of acceptedCorrect) {
  for (const edit of edits(word)) {
    const next = { word, freq: count, edit: edit.edit };
    const prev = index.get(edit.word);
    if (!prev || better({ ...next, score: count }, { ...prev, score: prev.freq })) {
      index.set(edit.word, next);
    }
  }
}

const suspects: Suspect[] = [];
let named = 0;
for (const [stem] of stems) {
  if (excluded.has(stem)) continue;
  const stemFreq = freq.get(stem) ?? 0;
  const hit = mainPassHit(stem, stemFreq, index, acceptedCorrect);
  if (!hit || !checker.correct(stem)) continue;
  const origin = originOf(stem, sourceFlags, lists);
  if (lists.get("names.txt")?.has(stem)) named++;
  suspects.push({
    suspect: stem,
    correct: hit.word,
    suspectFreq: stemFreq,
    correctFreq: hit.freq,
    origin,
    edit: hit.edit,
    score: hit.score,
  });
}

const sfxByFlag = new Map<string, Rule[]>();
const pfxByFlag = new Map<string, Rule[]>();
for (const rule of rules) {
  const table = rule.type === "SFX" ? sfxByFlag : pfxByFlag;
  const list = table.get(rule.flag);
  if (list) list.push(rule);
  else table.set(rule.flag, [rule]);
}

const derived: Derived[] = [];
const seenDerived = new Set<string>();
let generated = 0;

function remember(form: string, stem: string, flags: string, flag: string, note: string, affixes: number): boolean {
  generated++;
  if (form === stem) return true;
  if (stems.has(form) || excluded.has(form) || !isDictionaryWord(form)) return false;
  if (seenDerived.has(form)) return false;
  seenDerived.add(form);
  const hit = mainPassHit(form, freq.get(form) ?? 0, index, acceptedCorrect);
  if (hit && checker.correct(form)) {
    derived.push({ form, stem, flags, flag, note: `${note}; likely ${hit.word} (${hit.edit})`, affixes, hit });
  }
  return true;
}

function suffixContinuations(form: string, cont: string, stem: string, flags: string, flag: string, note: string, affixes: number) {
  if (affixes >= 3 || !cont) return;
  for (const flagChar of cont) {
    for (const outer of sfxByFlag.get(flagChar) ?? []) {
      if (outer.circumfix) continue;
      const next = applyRule(form, outer);
      if (!next) continue;
      const outerNote = `${note} + ${ruleNote(outer)}`;
      if (remember(next, stem, flags, flag, outerNote, affixes + 1)) {
        suffixContinuations(next, outer.cont, stem, flags, flag, outerNote, affixes + 1);
      }
    }
  }
}

function crossPrefixes(suffix: Rule, flags: string): Rule[] {
  const found = new Map<string, Rule>();
  const consider = (rule: Rule) => {
    if (!rule.cross || rule.circumfix !== suffix.circumfix) return;
    const prefixOuter =
      flags.includes(suffix.flag) && (suffix.cont.includes(rule.flag) || flags.includes(rule.flag));
    const suffixOuter =
      flags.includes(rule.flag) && (rule.cont.includes(suffix.flag) || flags.includes(suffix.flag));
    if (!prefixOuter && !suffixOuter) return;
    found.set(`${rule.flag}\0${rule.strip}\0${rule.add}\0${rule.pattern}`, rule);
  };
  if (flags.includes(suffix.flag)) {
    for (const flagChar of suffix.cont) for (const rule of pfxByFlag.get(flagChar) ?? []) consider(rule);
  }
  for (const flagChar of flags) for (const rule of pfxByFlag.get(flagChar) ?? []) consider(rule);
  return [...found.values()];
}

let stemIndex = 0;
for (const [stem, flags] of stems) {
  stemIndex++;
  if (stemIndex % 20000 === 0) console.error(`expand ${stemIndex} stems, derived ${derived.length}`);
  const suffixRules: Rule[] = [];
  const prefixRules: Rule[] = [];
  for (const flag of flags) {
    for (const rule of sfxByFlag.get(flag) ?? []) suffixRules.push(rule);
    for (const rule of pfxByFlag.get(flag) ?? []) prefixRules.push(rule);
  }
  for (const rule of suffixRules) {
    if (rule.circumfix) continue;
    const form = applyRule(stem, rule);
    if (!form) continue;
    const note = ruleNote(rule);
    if (remember(form, stem, flags, rule.flag, note, 1)) {
      suffixContinuations(form, rule.cont, stem, flags, rule.flag, note, 1);
    }
  }
  for (const rule of prefixRules) {
    if (rule.circumfix) continue;
    const form = applyRule(stem, rule);
    if (!form) continue;
    const note = ruleNote(rule);
    if (remember(form, stem, flags, rule.flag, note, 1)) {
      suffixContinuations(form, rule.cont, stem, flags, rule.flag, note, 1);
    }
  }
  for (const suffix of suffixRules) {
    if (!suffix.cross) continue;
    const mid = applyRule(stem, suffix);
    if (!mid) continue;
    const verb = suffix.flag === "v" || suffix.cont.includes("w");
    for (const prefix of crossPrefixes(suffix, flags)) {
      const form = applyRule(mid, prefix);
      if (!form) continue;
      const note = `${ruleNote(prefix)} + ${ruleNote(suffix)}${verb ? "; verb inflection" : ""}`;
      if (remember(form, stem, flags, suffix.flag, note, 2)) {
        suffixContinuations(form, suffix.cont + prefix.cont, stem, flags, suffix.flag, note, 2);
      }
    }
  }
}

function compareRows(a: Hit & { suspect: string }, b: Hit & { suspect: string }): number {
  const tier = tierOf(a.edit, a.word) - tierOf(b.edit, b.word);
  return tier || b.score - a.score || b.freq - a.freq || (a.suspect < b.suspect ? -1 : a.suspect > b.suspect ? 1 : 0);
}

suspects.sort((a, b) =>
  compareRows(
    { ...a, word: a.correct, freq: a.correctFreq, edit: a.edit, score: a.score, suspect: a.suspect },
    { ...b, word: b.correct, freq: b.correctFreq, edit: b.edit, score: b.score, suspect: b.suspect },
  ),
);
derived.sort((a, b) => compareRows({ ...a.hit, suspect: a.form }, { ...b.hit, suspect: b.form }));

function countBy(rows: { edit: EditClass }[]): Map<EditClass, number> {
  const counts = new Map<EditClass, number>();
  for (const row of rows) counts.set(row.edit, (counts.get(row.edit) ?? 0) + 1);
  return counts;
}

const suspectCounts = countBy(suspects);
const derivedCounts = countBy(derived.map((row) => ({ edit: row.hit.edit })));

await mkdir(outDir, { recursive: true });
const suspectLines = [
  "suspect\tlikely_correct\tsuspect_freq\tcorrect_freq\torigin\tedit_class",
  ...suspects.map((row) =>
    [row.suspect, row.correct, row.suspectFreq, row.correctFreq, row.origin, row.edit].join("\t"),
  ),
];
const derivedLines = [
  "form\tstem/flags\tflag\tnote",
  ...derived.map((row) =>
    [row.form, row.flags ? `${row.stem}/${row.flags}` : row.stem, row.flag, row.note].join("\t"),
  ),
];
await Promise.all([
  writeFile(join(outDir, "suspects.tsv"), `${suspectLines.join("\n")}\n`),
  writeFile(join(outDir, "derived.tsv"), `${derivedLines.join("\n")}\n`),
]);

const CONFIRMED: [string, string][] = [
  ["শিরনাম", "শিরোনাম"],
  ["অনিষ্ঠ", "অনিষ্ট"],
  ["অন্তকরণ", "অন্তঃকরণ"],
  ["পক্ক", "পক্ব"],
  ["নিরব", "নীরব"],
  ["নিরস", "নীরস"],
  ["ভ্রুক্ষেপ", "ভ্রূক্ষেপ"],
  ["পথমধ্যে", "পথিমধ্যে"],
  ["স্রোতঃস্বতী", "স্রোতস্বতী"],
  ["শ্রীমতি", "শ্রীমতী"],
  ["গগণ", "গগন"],
  ["গনিত", "গণিত"],
  ["মনিষী", "মনীষী"],
  ["উভয়চর", "উভচর"],
  ["তর্জনি", "তর্জনী"],
  ["ব্যাপি", "ব্যাপী"],
  ["ক্রুর", "ক্রূর"],
];

function locate(form: string): string {
  const stem = suspects.find((row) => row.suspect === form);
  if (stem) return `suspect → ${stem.correct} ${stem.edit} ${stem.suspectFreq}/${stem.correctFreq} (${stem.origin})`;
  const affix = derived.find((row) => row.form === form);
  if (affix) {
    return `derived → ${affix.hit.word} ${affix.hit.edit} ${freq.get(form) ?? 0}/${affix.hit.freq} via ${affix.stem}/${affix.flags} flag ${affix.flag}`;
  }
  const asCorrect = suspects.find((row) => row.correct === form);
  return asCorrect ? `listed as likely_correct of ${asCorrect.suspect}` : "not flagged";
}

const countLines = (counts: Map<EditClass, number>) =>
  EDIT_CLASSES.filter((edit) => counts.has(edit))
    .map((edit) => `${edit}\t${counts.get(edit) ?? 0}`)
    .join("\n");

const top = suspects
  .slice(0, 60)
  .map(
    (row, index) =>
      `${index + 1}\t${row.suspect}\t${row.correct}\t${row.suspectFreq}\t${row.correctFreq}\t${row.edit}\t${row.origin}`,
  )
  .join("\n");

const confirmedLines = CONFIRMED.map(([wrong, right]) => {
  const wrongFreq = freq.get(wrong) ?? 0;
  const rightFreq = freq.get(right) ?? 0;
  return `${wrong}\t${wrongFreq}\t${right}\t${rightFreq}\t${locate(wrong)}`;
}).join("\n");

const summary = [
  `stems ${stems.size}`,
  `index ${index.size}`,
  `suspects ${suspects.length}`,
  `named suspects ${named}`,
  `derived ${derived.length}`,
  `generated forms considered ${generated}`,
  `accepted frequent words ${acceptedCorrect.size}`,
  "",
  "suspects by edit_class",
  countLines(suspectCounts),
  "",
  "derived by edit_class",
  countLines(derivedCounts),
  "",
  "top 60 suspects",
  top,
  "",
  "confirmed examples",
  confirmedLines,
].join("\n");

await writeFile(join(outDir, "summary.txt"), `${summary}\n`);
console.log(summary);
