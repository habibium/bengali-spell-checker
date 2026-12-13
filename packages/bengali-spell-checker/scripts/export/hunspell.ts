import { normalize } from "../../src/normalize.ts";

const FORBIDDEN = "!";
const COMPOUND_BEGIN = "{";
const COMPOUND_END = "}";
const COMPOUND_PERMIT = "+";
const NEW_FLAGS = [FORBIDDEN, COMPOUND_BEGIN, COMPOUND_END, COMPOUND_PERMIT];

const VIRAMA = "\u09CD";
const NUKTA = "\u09BC";
const ZWNJ = "\u200C";
const ZWJ = "\u200D";
const TA = "\u09A4";
const KHANDA_TA = "\u09CE";
// Hunspell 1.7.2 (Debian, Ubuntu) splits words at spacing vowel signs such as ি and ে unless WORDCHARS lists them.
const BENGALI_MARKS = Array.from({ length: 0x80 }, (_, i) => String.fromCodePoint(0x0980 + i))
  .filter((char) => /\p{M}/u.test(char))
  .join("");

// Letters Bengali writers confuse. Hunspell-only: the engine reranks by frequency instead.
const SUGGEST_MAP = [
  "\u09BF\u09C0",
  "\u09C1\u09C2",
  "\u0987\u0988",
  "\u0989\u098A",
  "\u09B6\u09B7\u09B8",
  "\u09A8\u09A3",
  "\u099C\u09AF",
  "\u09B0(\u09A1\u09BC)(\u09A2\u09BC)",
  "\u0999\u0982",
  "\u09CE\u09A4",
];

export interface HunspellInput {
  aff: string;
  dic: string;
  /** Exact surface forms the engine rejects although the affix rules generate them. */
  forbidden: Iterable<string>;
  compoundHeads: string[];
  compoundSuffixes: string[];
  /** The engine's default-mode verdict, used to pick valid compound right sides. */
  accepts: (word: string) => boolean;
  /** Replaces the built aff's REP table. Hunspell tries these in order and does not rerank them; duplicates are dropped. */
  rep: [string, string][];
  /** Adjacent-key pairs for KEY. */
  keyPairs: [string, string][];
  header: string[];
}

export interface HunspellOutput {
  aff: string;
  dic: string;
  stats: { entries: number; compoundBegin: number; compoundEnd: number; forbidden: number; iconv: number };
}

export function exportHunspell(input: HunspellInput): HunspellOutput {
  const affLines = input.aff.replace(/^\uFEFF/, "").split(/\r?\n/);
  const used = new Set<string>();
  for (const line of affLines) {
    const fields = line.trim().split(/\s+/);
    if (fields[0] !== "SFX" && fields[0] !== "PFX") continue;
    used.add(fields[1]);
    const slash = fields[3]?.indexOf("/") ?? -1;
    if (slash >= 0) for (const flag of fields[3].slice(slash + 1)) used.add(flag);
  }
  for (const flag of NEW_FLAGS) {
    if (used.has(flag)) throw new Error(`flag ${flag} is already used by the built aff`);
  }

  const body: string[] = [];
  let tryLine = "";
  for (const raw of affLines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const fields = line.split(/\s+/);
    if (fields[0] === "SET" || fields[0] === "FLAG" || fields[0] === "REP") continue;
    if (fields[0] === "TRY") {
      tryLine = line;
      continue;
    }
    if (fields[0] === "SFX" || fields[0] === "PFX") {
      const isHeader = fields.length === 4 && /^[YN]$/.test(fields[2]) && /^\d+$/.test(fields[3]);
      if (!isHeader && fields[0] === "SFX") {
        const [append, cont = ""] = fields[3].split("/");
        fields[3] = `${append}/${cont}${COMPOUND_PERMIT}`;
      }
      body.push(fields.join(" "));
      continue;
    }
    body.push(line);
  }

  const iconv = iconvTable();
  const rep = [...new Map(input.rep.map((pair) => [pair.join("\t"), pair])).values()];
  const aff = [
    ...input.header.map((line) => `# ${line}`.trimEnd()),
    "SET UTF-8",
    "FLAG UTF-8",
    "LANG bn_BD",
    tryLine,
    `WORDCHARS ${BENGALI_MARKS}${ZWNJ}${ZWJ}`,
    `FORBIDDENWORD ${FORBIDDEN}`,
    `COMPOUNDBEGIN ${COMPOUND_BEGIN}`,
    `COMPOUNDEND ${COMPOUND_END}`,
    `COMPOUNDPERMITFLAG ${COMPOUND_PERMIT}`,
    "COMPOUNDMIN 2",
    "COMPOUNDWORDMAX 2",
    // On the eval sets, compound and split suggestions push the right fix out of the top five.
    "MAXCPDSUGS 0",
    "NOSPLITSUGS",
    `KEY ${input.keyPairs.map((pair) => pair.join("")).join("|")}`,
    `REP ${rep.length}`,
    ...rep.map(([from, to]) => `REP ${from} ${to}`),
    `MAP ${SUGGEST_MAP.length}`,
    ...SUGGEST_MAP.map((group) => `MAP ${group}`),
    // ICONV runs before IGNORE, so a joiner inside ত্ + ZWJ still reaches the khanda-ta rule.
    `ICONV ${iconv.length}`,
    ...iconv.map(([from, to]) => `ICONV ${from} ${to}`),
    "IGNORE \u200B\u200C\u200D\uFEFF",
    ...body,
  ]
    .filter((line) => line !== "")
    .join("\n")
    .concat("\n");

  // Hunspell tests FORBIDDENWORD on the first homonym only, so forbidden forms precede their stems.
  const forbidden = [...new Set(input.forbidden)].sort();
  const entries = forbidden.map((word) => `${word}/${FORBIDDEN}`);
  let compoundBegin = 0;
  for (const raw of input.dic.replace(/^\uFEFF/, "").split(/\r?\n/).slice(1)) {
    const line = raw.trim();
    if (!line) continue;
    const slash = line.indexOf("/");
    const word = slash < 0 ? line : line.slice(0, slash);
    let flags = slash < 0 ? "" : line.slice(slash + 1);
    if (canBeginCompound(word)) {
      flags += COMPOUND_BEGIN;
      compoundBegin++;
    }
    entries.push(flags ? `${word}/${flags}` : word);
  }
  const rightSides = new Set<string>();
  for (const head of input.compoundHeads) {
    for (const suffix of ["", ...input.compoundSuffixes]) {
      const form = head + suffix;
      if (input.accepts(form)) rightSides.add(form);
    }
  }
  for (const form of [...rightSides].sort()) entries.push(`${form}/${COMPOUND_END}`);

  return {
    aff,
    dic: `${entries.length}\n${entries.join("\n")}\n`,
    stats: {
      entries: entries.length,
      compoundBegin,
      compoundEnd: rightSides.size,
      forbidden: forbidden.length,
      iconv: iconv.length,
    },
  };
}

/** Mirrors the engine's rule: the left part has two or more base letters and does not end in a hasanta. */
function canBeginCompound(word: string): boolean {
  if (word.endsWith(VIRAMA)) return false;
  let letters = 0;
  for (const ch of word) if (isBaseLetter(ch)) letters++;
  return letters >= 2;
}

function isBaseLetter(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return (
    (c >= 0x0985 && c <= 0x098c) ||
    (c >= 0x098f && c <= 0x0990) ||
    (c >= 0x0993 && c <= 0x0994) ||
    (c >= 0x0995 && c <= 0x09b9) ||
    c === 0x09ce ||
    (c >= 0x09dc && c <= 0x09df) ||
    (c >= 0x09e0 && c <= 0x09e1) ||
    (c >= 0x09f0 && c <= 0x09f1)
  );
}

function consonants(): string[] {
  const out: string[] = [];
  for (let c = 0x0995; c <= 0x09b9; c++) {
    const ch = String.fromCodePoint(c);
    if (/\p{L}/u.test(ch)) out.push(ch);
  }
  return out;
}

/**
 * Input conversions that reproduce `normalize()` where Hunspell can: NFC for Bengali,
 * nukta folding, and the khanda-ta spellings. Each entry is checked against `normalize()`.
 */
export function iconvTable(): [string, string][] {
  const table: [string, string][] = [
    ["\u09DC", "\u09A1\u09BC"],
    ["\u09DD", "\u09A2\u09BC"],
    ["\u09DF", "\u09AF\u09BC"],
    ["\u09C7\u09BE", "\u09CB"],
    ["\u09C7\u09D7", "\u09CC"],
    [`${VIRAMA}\u09AF${NUKTA}`, `${VIRAMA}\u09AF`],
    [`${VIRAMA}\u09DF`, `${VIRAMA}\u09AF`],
    [`${TA}${VIRAMA}${ZWJ}`, KHANDA_TA],
    [`${TA}${VIRAMA}_`, KHANDA_TA],
    [`${TA}${VIRAMA}${ZWNJ}_`, KHANDA_TA],
  ];
  // normalize() keeps ত্ after a hasanta or at the start of a word. Hunspell converts the longest
  // match first, so these identity entries shield those spellings from the khanda-ta entries.
  table.push([`${VIRAMA}${TA}${VIRAMA}_`, `${VIRAMA}${TA}${VIRAMA}`]);
  const keepsConjunct = new Set(["ত", "থ", "ন", "ব", "ম", "য", "র"]);
  for (const c of consonants()) {
    if (!keepsConjunct.has(c)) {
      table.push([`${TA}${VIRAMA}${c}`, `${KHANDA_TA}${c}`]);
      table.push([`${TA}${VIRAMA}${ZWNJ}${c}`, `${KHANDA_TA}${c}`]);
      table.push([`${VIRAMA}${TA}${VIRAMA}${c}`, `${VIRAMA}${TA}${VIRAMA}${c}`]);
      table.push([`_${TA}${VIRAMA}${c}`, `${TA}${VIRAMA}${c}`]);
    }
  }
  const keepsNukta = new Set(["ড", "ঢ", "য"]);
  for (const c of [...consonants(), KHANDA_TA, "\u09F0", "\u09F1"]) {
    if (!keepsNukta.has(c)) table.push([`${c}${NUKTA}`, c]);
  }
  for (const [from, to] of table) {
    const atStart = from.startsWith("_");
    const pattern = from.slice(atStart ? 1 : 0, from.endsWith("_") ? -1 : undefined);
    const lead = atStart ? "" : "ক";
    if (normalize(lead + pattern) !== lead + to) {
      throw new Error(`ICONV ${JSON.stringify(from)} -> ${JSON.stringify(to)} disagrees with normalize()`);
    }
  }
  return table;
}

/** `pattern<TAB>replacement` lines; `#` starts a comment. */
export function parseRepTable(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.startsWith("#")) continue;
    const [from = "", to = ""] = raw.split("\t");
    if (!from.replace(/^\^|\$$/g, "") || !to || /\s/.test(from + to)) throw new Error(`bad REP line ${JSON.stringify(raw)}`);
    out.push([from, to]);
  }
  return out;
}

/** The engine's one-letter confusion classes (ি/ী, ন/ণ ...) as REP swaps. The engine ranks these above every other edit. */
export function classSwapsFromRust(suggestRs: string): [string, string][] {
  const match = /const CLASSES: \[&str; \d+\] = \[([^\]]*)\]/u.exec(suggestRs);
  if (!match) throw new Error("CLASSES not found in suggest.rs");
  const swaps: [string, string][] = [];
  for (const [, group] of match[1].matchAll(/"([^"]+)"/gu)) {
    const letters = [...group];
    for (const from of letters) for (const to of letters) if (from !== to) swaps.push([from, to]);
  }
  if (swaps.length < 10) throw new Error(`only ${swaps.length} class swaps parsed from suggest.rs`);
  return swaps;
}

/** Reads the engine's key-slip table from the Rust core, one pair per neighbour. */
export function keyPairsFromRust(suggestRs: string): [string, string][] {
  const start = suggestRs.indexOf("fn keyboard_alts(");
  const end = suggestRs.indexOf("_ =>", start);
  if (start < 0 || end < 0) throw new Error("keyboard_alts() not found in suggest.rs");
  const pairs = new Map<string, [string, string]>();
  for (const [, key, alts] of suggestRs.slice(start, end).matchAll(/'(.)' => &\[([^\]]*)\]/gu)) {
    for (const [, alt] of alts.matchAll(/'(.)'/gu)) {
      const pair = [key, alt].sort() as [string, string];
      pairs.set(pair.join(""), pair);
    }
  }
  if (pairs.size < 10) throw new Error(`only ${pairs.size} key pairs parsed from suggest.rs`);
  return [...pairs.values()];
}

/** Reads the compound case endings from the Rust core so the two cannot drift apart. */
export function compoundSuffixesFromRust(checkerRs: string): string[] {
  const start = checkerRs.indexOf("fn compound_suffixes()");
  const end = checkerRs.indexOf(".into_iter()", start);
  if (start < 0 || end < 0) throw new Error("compound_suffixes() not found in checker.rs");
  const suffixes = [...checkerRs.slice(start, end).matchAll(/"([^"]+)"/g)].map((m) => normalize(m[1]));
  if (suffixes.length < 10) throw new Error(`only ${suffixes.length} compound suffixes parsed from checker.rs`);
  return suffixes;
}
