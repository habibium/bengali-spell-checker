import { normalize } from "../src/normalize.ts";

export interface BuildStats {
  entriesIn: number;
  entriesOut: number;
  rejected: string[];
  duplicatesMerged: number;
  unknownFlagsDropped: number;
  affixRulesIn: number;
  affixRulesOut: number;
  affixGroupsMerged: string[];
  flagAliases: Record<string, string>;
  repIn: number;
  repOut: number;
  nounPluralFlagsAdded: number;
  nounCaseFlagsAdded: number;
  /** Case flags granted because the stem is a frequent word with no affixes. */
  nounCaseFromFrequency: number;
  /** High-vowel stems of the কেনা class that gained the verb flag. */
  verbClassStems: number;
}

export interface BuildResult {
  aff: string;
  dic: string;
  /** Exact removal surfaces, one per line. `word/stem` entries are applied to `dic` instead. */
  removals: string;
  stats: BuildStats;
}

type AffixType = "SFX" | "PFX";

interface AffixRule {
  strip: string;
  add: string;
  continuation: string;
  condition: string;
}

interface AffixGroup {
  type: AffixType;
  flag: string;
  cross: string;
  rules: AffixRule[];
}

type Position =
  | { kind: "any" }
  | { kind: "char"; ch: string }
  | { kind: "class"; negated: boolean; members: string[] };

const WS = /\s+/;
// Must start with a Bengali letter; '.', '-' and '’' occur in abbreviations, compounds and loanwords.
const VALID_WORD = /^[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1][\u0980-\u09FF.\-\u2019]*$/u;
const ALIAS_POOL = [..."ABDFHKQY123456789"];

function conditionBalanced(condition: string): boolean {
  let depth = 0;
  for (const c of condition) {
    if (c === "[") {
      depth++;
    } else if (c === "]") {
      if (depth === 0) return false;
      depth--;
    }
  }
  return depth === 0;
}

// Source .aff drops the "[" of some negated classes, e.g. "^য়া]া" for "[^য়া]া".
function repairCondition(condition: string): string {
  if (conditionBalanced(condition)) return condition;
  const repaired = `[${condition}`;
  if (condition.startsWith("^") && conditionBalanced(repaired)) return repaired;
  throw new Error(`Unbalanced affix condition "${condition}"`);
}

function parseCondition(condition: string): Position[] {
  const chars = [...condition];
  const out: Position[] = [];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === ".") {
      out.push({ kind: "any" });
    } else if (c === "[") {
      const close = chars.indexOf("]", i + 1);
      if (close < 0) throw new Error(`Unclosed [ in affix condition "${condition}"`);
      let members = chars.slice(i + 1, close);
      const negated = members[0] === "^";
      if (negated) members = members.slice(1);
      out.push({ kind: "class", negated, members });
      i = close;
    } else {
      out.push({ kind: "char", ch: c });
    }
  }
  return out;
}

function charClass(negated: boolean, members: Iterable<string>): Position {
  const list = [...new Set(members)];
  if (negated && list.length === 0) return { kind: "any" };
  if (!negated && list.length === 1) return { kind: "char", ch: list[0] };
  return { kind: "class", negated, members: list };
}

// A bracket member like U+09DF normalizes to two code points, so one class
// position becomes alternatives of one or two positions.
function expandPosition(p: Position): Position[][] {
  if (p.kind === "any") return [[p]];
  if (p.kind === "char") {
    return [[...normalize(p.ch)].map((ch) => ({ kind: "char" as const, ch }))];
  }

  const singles = new Set<string>();
  const basesByMark = new Map<string, Set<string>>();
  for (const m of p.members) {
    const n = [...normalize(m)];
    if (n.length === 1) {
      singles.add(n[0]);
    } else if (n.length === 2) {
      const bases = basesByMark.get(n[1]) ?? new Set<string>();
      bases.add(n[0]);
      basesByMark.set(n[1], bases);
    } else if (n.length > 2) {
      throw new Error(`Unexpected normalization of condition member "${m}"`);
    }
  }

  const pairAlternatives = [...basesByMark].map(([mark, bases]) => [
    charClass(p.negated, bases),
    { kind: "char" as const, ch: mark },
  ]);

  if (!p.negated) {
    return [...(singles.size ? [[charClass(false, singles)]] : []), ...pairAlternatives];
  }
  if (!basesByMark.size) return [[charClass(true, singles)]];
  // "Not য়" = a single char that is not a nukta, or a nukta whose base is not য.
  return [[charClass(true, [...singles, ...basesByMark.keys()])], ...pairAlternatives];
}

function formatPosition(p: Position): string {
  if (p.kind === "any") return ".";
  if (p.kind === "char") return p.ch;
  return `[${p.negated ? "^" : ""}${p.members.join("")}]`;
}

export function rewriteCondition(condition: string): string[] {
  let sequences: Position[][] = [[]];
  for (const p of parseCondition(condition)) {
    const alternatives = expandPosition(p);
    sequences = sequences.flatMap((s) => alternatives.map((a) => [...s, ...a]));
  }
  const out = sequences.map((s) => (s.length ? s.map(formatPosition).join("") : "."));
  return [...new Set(out)];
}

function affixText(field: string): string {
  // "." as an affix is the author's shorthand for "nothing"; Hunspell would add a literal dot.
  return field === "0" || field === "." ? "" : normalize(field);
}

function parseRule(fields: string[]): AffixRule {
  let [, , strip, addField, condition] = fields;
  if (condition === undefined) {
    condition = ".";
    if (addField.length > 1 && addField.endsWith(".")) addField = addField.slice(0, -1);
  }
  const slash = addField.indexOf("/");
  return {
    strip: affixText(strip),
    add: affixText(slash < 0 ? addField : addField.slice(0, slash)),
    continuation: slash < 0 ? "" : addField.slice(slash + 1),
    condition: repairCondition(condition),
  };
}

function parseMapItems(line: string): string[] {
  // A base plus U+09BC is one letter. Parenthetical English notes in the source aff are not groups.
  const chars = [...line.split("#")[0]];
  const items: string[] = [];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (/\s/u.test(c) || c === ")") continue;
    if (c === "(") {
      const close = chars.indexOf(")", i + 1);
      if (close < 0) break;
      const inner = chars.slice(i + 1, close).join("");
      i = close;
      if (!inner || /\s|[A-Za-z]/u.test(inner)) continue;
      items.push(normalize(inner));
      continue;
    }
    let cluster = c;
    if (chars[i + 1] === "\u09BC") cluster += chars[++i];
    items.push(normalize(cluster));
  }
  return items;
}

function flagsOf(dicLine: string): string {
  const slash = dicLine.indexOf("/");
  return slash < 0 ? "" : dicLine.slice(slash + 1).split(WS)[0];
}

const PLURAL_MARKERS = ["গুলোর", "গুলির", "গুলার"];
const PLURAL_LOCATIVES = ["টাতে", "টাতেই", "টাতেও", "টিতে", "টিতেই", "টিতেও", "গুলোতে", "গুলোতেই", "গুলোতেও", "গুলোয়"];
// ৎ and nukta sit outside the ক–হ block; ড় ঢ় য় stems end in nukta after NFC.
const CONSONANT = `[কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহৎ${"\u09BC"}]`;
const CONSONANT_CHARS = new Set([..."কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহ"]);
const PERSON_PLURAL = ["রা", "রাও", "রাই", "দের", "দেরও", "দেরই", "দেরকে"];
// Stems that already carry one of these take case or plural endings in the source aff.
const NOUN_MARK_FLAGS = new Set(["L", "r", "a", "h", "I", "p", "P", "M"]);

interface NounCaseFlags {
  pluralFlag: string;
  caseFlag: string;
}

function suffixRule(add: string, condition: string): AffixRule {
  return { strip: "", add: normalize(add), continuation: "", condition };
}

function findPluralGroup(groups: Iterable<AffixGroup>): AffixGroup | undefined {
  const markers = new Set(PLURAL_MARKERS.map((add) => normalize(add)));
  const found = [...groups].filter((g) => {
    if (g.type !== "SFX") return false;
    const adds = new Set(g.rules.map((r) => r.add));
    for (const marker of markers) if (!adds.has(marker)) return false;
    return true;
  });
  if (found.length > 1) throw new Error("More than one plural affix group");
  return found[0];
}

// ৎ becomes ত before a vowel sign: জগৎ + ের → জগতের.
function consonantCaseRules(adds: string[]): AffixRule[] {
  return adds.flatMap((add) => {
    if (!/^[া-ৌ]/.test(add)) return [suffixRule(add, CONSONANT)];
    return [
      suffixRule(add, CONSONANT.replace("ৎ", "")),
      { strip: "ৎ", add: normalize(`ত${add}`), continuation: "", condition: "ৎ" },
    ];
  });
}

function nounCaseRules(): AffixRule[] {
  const consonantEndings = ["ে", "েই", "েও", "ের", "েরই", "েরও", "কে", "কেই", "কেও", ...PERSON_PLURAL, "েরা", "েরাও", "েরাই"];
  const endings: [string, string[]][] = [
    ["[াোুূৃেৈৌ]", ["য়", "তে", "তেই", "তেও", "র", "রই", "রও", "কে", "কেই", "কেও", ...PERSON_PLURAL]],
    ["[িী]", ["তে", "তেই", "তেও", "র", "রই", "রও", "কে", "কেই", "কেও", ...PERSON_PLURAL]],
    ["[অআইঈউঊএঐওঔ]", ["য়ে", "য়ের", "য়েরই", "য়েরও", "তে", "তেই", "তেও", "কে", "কেই", "কেও", ...PERSON_PLURAL]],
    // ং takes য়ে/য়ের, not ে/ের. Wikipedia barely uses the ই/ও clitics or এর here.
    ["ং", ["য়ে", "য়ের", "কে", "রা", "দের"]],
  ];
  return [
    ...consonantCaseRules(consonantEndings),
    ...endings.flatMap(([condition, adds]) => adds.map((add) => suffixRule(add, condition))),
  ];
}

// Flag h (human nouns such as চিকিৎসক) already has দের and েরা, but রা skips most consonants.
function addHumanPersonPlurals(groups: Map<string, AffixGroup>) {
  const human = groups.get("SFX h");
  if (!human) return;
  for (const add of ["রা", "রাও", "রাই"]) human.rules.push(suffixRule(add, CONSONANT));
  for (const add of ["দেরও", "দেরই", "দেরকে"]) human.rules.push(suffixRule(add, "."));
  const era = normalize("েরা");
  const conditions = [...new Set(human.rules.filter((r) => r.add === era).map((r) => r.condition))];
  for (const condition of conditions) {
    for (const add of ["েরাও", "েরাই"]) human.rules.push(suffixRule(add, condition));
  }
}

// nspell's continuation classes are unreliable, so case endings are a flat flag on the stem.
function addNounCaseEndings(groups: Map<string, AffixGroup>, pool: string[]): NounCaseFlags | undefined {
  const plural = findPluralGroup(groups.values());
  if (!plural) return undefined;

  for (const add of PLURAL_LOCATIVES) plural.rules.push(suffixRule(add, "."));

  const caseFlag = pool.shift();
  if (!caseFlag) throw new Error("Ran out of flags for noun case endings");
  groups.set(`SFX ${caseFlag}`, { type: "SFX", flag: caseFlag, cross: "Y", rules: nounCaseRules() });
  return { pluralFlag: plural.flag, caseFlag };
}

function frequencyWords(source: string): Set<string> {
  const out = new Set<string>();
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const word = normalize((line.split("\t")[0] ?? "").trim());
    if (word) out.add(word);
  }
  return out;
}

// A final র is usually an inflected form stored as its own stem. ৎ never takes a vowel sign.
function bareNounShape(word: string): boolean {
  const chars = [...word];
  if (chars.length < 4) return false;
  let last = chars[chars.length - 1];
  if (last === "\u09BC") last = chars[chars.length - 2] ?? "";
  if (last === "র" || last === "ৎ") return false;
  return CONSONANT_CHARS.has(last);
}

function hasNounMark(flags: Set<string>, pluralFlag: string): boolean {
  if (flags.has("L") || flags.has(pluralFlag)) return true;
  for (const flag of NOUN_MARK_FLAGS) if (flags.has(flag)) return true;
  return false;
}

function grantNounFlags(
  words: Map<string, Set<string>>,
  noun: NounCaseFlags,
  frequent: Set<string>,
  bareSources: Set<string>,
): { plural: number; case: number; fromFrequency: number } {
  let plural = 0;
  let caseAdded = 0;
  let fromFrequency = 0;
  for (const [word, flags] of words) {
    const hadPlural = flags.has(noun.pluralFlag);
    const marked = hasNounMark(flags, noun.pluralFlag);
    // The source left the stem unclassified. A frequent consonant-final one still inflects.
    const fromList = !marked && flags.size === 0 && bareSources.has(word) && frequent.has(word) && bareNounShape(word);
    if (!marked && !fromList) continue;
    if (flags.has("L") && !hadPlural) {
      flags.add(noun.pluralFlag);
      plural++;
    }
    if (!flags.has(noun.caseFlag)) {
      flags.add(noun.caseFlag);
      caseAdded++;
      if (fromList) fromFrequency++;
    }
  }
  return { plural, case: caseAdded, fromFrequency };
}

// Perfect and future prefixes rewrite ে/ো to ি/ু. The কেনা class is stored as the high stem (কিনা) with flag v.
// The citation form কেনা is only the verbal noun (flags i and ট), so the high stem never got v.
function midToHigh(groups: Map<string, AffixGroup>): Map<string, string> {
  const verb = groups.get("SFX v");
  if (!verb) return new Map();
  const cont = new Set<string>();
  for (const rule of verb.rules) for (const flag of rule.continuation) cont.add(flag);
  const out = new Map<string, string>();
  for (const group of groups.values()) {
    if (group.type !== "PFX" || !cont.has(group.flag)) continue;
    for (const rule of group.rules) {
      const pair = vowelHeightPair(rule.strip, rule.add);
      if (!pair) continue;
      const [mid, high] = pair;
      const prev = out.get(mid);
      if (!prev || high.length >= prev.length) out.set(mid, high);
    }
  }
  return out;
}

function vowelHeightPair(strip: string, add: string): [string, string] | undefined {
  if (!strip || !add || strip === add) return undefined;
  const left = [...strip];
  const right = [...add];
  if (left.length !== right.length) return undefined;
  let mid = "";
  let high = "";
  let diffs = 0;
  for (let i = 0; i < left.length; i++) {
    if (left[i] === right[i]) continue;
    diffs++;
    if (diffs > 1) return undefined;
    const change = left[i] + right[i];
    if (change === "েি" || change === "োু") {
      mid = strip;
      high = add;
    } else if (change === "িে" || change === "ুো") {
      mid = add;
      high = strip;
    } else {
      return undefined;
    }
  }
  if (diffs !== 1) return undefined;
  return [mid, high];
}

function grantVerbClass(words: Map<string, Set<string>>, groups: Map<string, AffixGroup>): number {
  const alt = midToHigh(groups);
  if (alt.size === 0) return 0;
  let added = 0;
  for (const [word, flags] of [...words]) {
    if (flags.has("v") || !word.endsWith("া")) continue;
    if (flags.size !== 2 || !flags.has("i") || !flags.has("ট")) continue;
    let mid = "";
    let high = "";
    for (const [onset, raised] of alt) {
      if (word.startsWith(onset) && onset.length > mid.length) {
        mid = onset;
        high = raised;
      }
    }
    if (!mid) continue;
    const stem = high + word.slice(mid.length);
    if (stem === word) continue;
    const stemFlags = words.get(stem);
    if (!stemFlags || stemFlags.has("v") || stemFlags.has("p") || stemFlags.has("P")) continue;
    stemFlags.add("v");
    added++;
  }
  return added;
}

export function isDictionaryWord(word: string): boolean {
  return VALID_WORD.test(word);
}

function parseWordLines(source: string): { word: string; noun: boolean }[] {
  const entries: { word: string; noun: boolean }[] = [];
  for (const raw of source.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let word = line;
    let noun = false;
    const slash = line.indexOf("/");
    if (slash >= 0) {
      word = line.slice(0, slash);
      if (!word || line.slice(slash + 1) !== "noun") {
        throw new Error(`Malformed word line: ${JSON.stringify(raw)}`);
      }
      noun = true;
    }
    word = normalize(word);
    if (!VALID_WORD.test(word)) throw new Error(`Malformed word line: ${JSON.stringify(raw)}`);
    entries.push({ word, noun });
  }
  return entries;
}

function parseRemovals(source: string): { word: string; stem: boolean }[] {
  const entries: { word: string; stem: boolean }[] = [];
  for (const raw of source.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let word = line;
    let stem = false;
    if (line.endsWith("/stem")) {
      word = line.slice(0, -"/stem".length);
      stem = true;
    }
    if (!word || word.includes("/")) throw new Error(`Malformed removals line: ${JSON.stringify(raw)}`);
    word = normalize(word);
    if (!VALID_WORD.test(word)) throw new Error(`Malformed removals line: ${JSON.stringify(raw)}`);
    entries.push({ word, stem });
  }
  return entries;
}

// γ only rewrites দেওয়া's cholito future, and its দে→দে rule keeps দেব. দিবো is the same future with দি.
function addColloquialDiFuture(groups: Map<string, AffixGroup>) {
  const group = groups.get("PFX \u03B3");
  if (!group) return;
  const de = normalize("দে");
  const di = normalize("দি");
  const keep = group.rules.find((r) => r.strip === de && r.add === de);
  if (!keep || group.rules.some((r) => r.strip === de && r.add === di)) return;
  group.rules.push({ ...keep, add: di });
}

export function buildDictionary(
  affSource: string,
  dicSource: string,
  extraWords = "",
  removals = "",
  frequency = "",
): BuildResult {
  const affLines = affSource.replace(/^\uFEFF/, "").split(/\r?\n/);
  const dicLines = dicSource.replace(/^\uFEFF/, "").split(/\r?\n/).slice(1).filter((l) => l.trim());

  const head: string[] = [];
  const tail: string[] = [];
  const reps: [string, string][] = [];
  const maps: string[][] = [];
  const groups = new Map<string, AffixGroup>();
  const affixGroupsMerged: string[] = [];
  let affixRulesIn = 0;

  for (let i = 0; i < affLines.length; i++) {
    const line = affLines[i];
    const fields = line.trim().split(WS);
    const directive = fields[0];

    if (!line.trim()) continue;
    if (directive.startsWith("#")) {
      if (/copyright/i.test(line)) head.push(line.trim());
      continue;
    }

    if (directive === "SET" || directive === "FLAG") continue;
    if (directive === "TRY") {
      tail.push(`TRY ${[...new Set(normalize(fields[1] ?? ""))].join("")}`);
    } else if (directive === "REP" || directive === "MAP") {
      const count = Number(fields[1]);
      for (let k = 0; k < count; k++) {
        const entry = affLines[++i].trim().split(WS);
        if (directive === "REP") reps.push([normalize(entry[1]), normalize(entry[2])]);
        else maps.push(parseMapItems(entry.slice(1).join(" ")));
      }
    } else if (directive === "SFX" || directive === "PFX") {
      const [type, flag, cross, countField] = fields as [AffixType, string, string, string];
      const key = `${type} ${flag}`;
      let group = groups.get(key);
      if (group) {
        if (group.cross !== cross) throw new Error(`${key} declared with both Y and N`);
        affixGroupsMerged.push(key);
      } else {
        group = { type, flag, cross, rules: [] };
        groups.set(key, group);
      }
      const count = Number(countField);
      for (let k = 0; k < count; k++) {
        const ruleFields = affLines[++i].trim().split(WS);
        if (ruleFields[0] !== type || ruleFields[1] !== flag) {
          throw new Error(`Line ${i + 1}: expected a ${key} rule, got "${affLines[i]}"`);
        }
        group.rules.push(parseRule(ruleFields));
        affixRulesIn++;
      }
    } else {
      tail.push(normalize(line.trim()));
    }
  }

  const defined = new Set([...groups.values()].map((g) => g.flag));
  const usedAnywhere = new Set([...defined, ...dicLines.flatMap((l) => [...flagsOf(l)])]);
  const pool = ALIAS_POOL.filter((c) => !usedAnywhere.has(c));

  // nspell keys affix groups by flag alone, so a flag that is both SFX and PFX
  // loses one of them. Give the PFX group its own flag and add it wherever the old one appears.
  const aliases = new Map<string, string>();
  for (const g of groups.values()) {
    if (g.type === "PFX" && groups.has(`SFX ${g.flag}`)) {
      const alias = pool.shift();
      if (!alias) throw new Error("Ran out of alias flags");
      aliases.set(g.flag, alias);
      g.flag = alias;
    }
  }

  addColloquialDiFuture(groups);
  const nounCase = addNounCaseEndings(groups, pool);
  addHumanPersonPlurals(groups);

  const expandFlags = (flags: string): string => {
    const out = new Set<string>();
    for (const f of flags) {
      if (!defined.has(f)) continue;
      out.add(f);
      const alias = aliases.get(f);
      if (alias) out.add(alias);
    }
    return [...out].join("");
  };

  const affBody = ["SET UTF-8", "FLAG UTF-8", ...head, ...tail];

  const seenReps = new Set<string>();
  const repOut = reps.filter(([from, to]) => {
    const key = `${from}\t${to}`;
    if (from === to || seenReps.has(key)) return false;
    seenReps.add(key);
    return true;
  });
  affBody.push(`REP ${repOut.length}`, ...repOut.map(([f, t]) => `REP ${f} ${t}`));

  const mapOut = maps.map((items) => [...new Set(items)]).filter((items) => items.length > 1);
  if (mapOut.length) {
    affBody.push(
      `MAP ${mapOut.length}`,
      ...mapOut.map((items) => `MAP ${items.map((s) => ([...s].length > 1 ? `(${s})` : s)).join("")}`),
    );
  }

  let affixRulesOut = 0;
  for (const g of groups.values()) {
    const lines = new Set<string>();
    for (const r of g.rules) {
      const cont = expandFlags(r.continuation);
      const add = (r.add || "0") + (cont ? `/${cont}` : "");
      for (const condition of rewriteCondition(r.condition)) {
        lines.add(`${g.type} ${g.flag} ${r.strip || "0"} ${add} ${condition}`);
      }
    }
    if (!lines.size) continue;
    affixRulesOut += lines.size;
    affBody.push("", `${g.type} ${g.flag} ${g.cross} ${lines.size}`, ...lines);
  }
  const aff = affBody.join("\n") + "\n";

  const words = new Map<string, Set<string>>();
  const rejected: string[] = [];
  let duplicatesMerged = 0;
  let unknownFlagsDropped = 0;
  for (const line of dicLines) {
    const slash = line.indexOf("/");
    const word = normalize(slash < 0 ? line : line.slice(0, slash)).trim();
    if (!VALID_WORD.test(word)) {
      rejected.push(line);
      continue;
    }
    const flags = words.get(word);
    if (flags) duplicatesMerged++;
    const merged = flags ?? new Set<string>();
    const rawFlags = flagsOf(line);
    unknownFlagsDropped += [...rawFlags].filter((f) => !defined.has(f)).length;
    for (const f of expandFlags(rawFlags)) merged.add(f);
    words.set(word, merged);
  }

  // Extra lists add words deliberately. A line without /noun stays uninflected.
  const bareSources = new Set<string>();
  for (const [word, flags] of words) if (flags.size === 0) bareSources.add(word);
  for (const { word, noun } of parseWordLines(extraWords)) {
    const flags = words.get(word) ?? new Set<string>();
    if (noun && defined.has("L")) flags.add("L");
    words.set(word, flags);
  }
  const parsedRemovals = parseRemovals(removals);
  for (const { word, stem } of parsedRemovals) {
    if (stem) words.delete(word);
  }
  const nounFlags = nounCase
    ? grantNounFlags(words, nounCase, frequencyWords(frequency), bareSources)
    : { plural: 0, case: 0, fromFrequency: 0 };
  const verbClassStems = grantVerbClass(words, groups);
  const dicLinesOut = [String(words.size)];
  for (const [word, flags] of words) dicLinesOut.push(flags.size ? `${word}/${[...flags].join("")}` : word);
  const removalLines = ["# Exact surface forms forbidden at runtime."];
  for (const { word, stem } of parsedRemovals) {
    if (!stem) removalLines.push(word);
  }

  return {
    aff,
    dic: dicLinesOut.join("\n") + "\n",
    removals: `${removalLines.join("\n")}\n`,
    stats: {
      entriesIn: dicLines.length,
      entriesOut: words.size,
      rejected,
      duplicatesMerged,
      unknownFlagsDropped,
      affixRulesIn,
      affixRulesOut,
      affixGroupsMerged,
      flagAliases: Object.fromEntries(aliases),
      repIn: reps.length,
      repOut: repOut.length,
      nounPluralFlagsAdded: nounFlags.plural,
      nounCaseFlagsAdded: nounFlags.case,
      nounCaseFromFrequency: nounFlags.fromFrequency,
      verbClassStems,
    },
  };
}
