// ZWSP, ZWNJ, ZWJ and BOM change rendering at most, never the spelling.

const KHANDA_TA = "\u09CE";
const TA = "\u09A4";
const VIRAMA = "\u09CD";
const ZWJ = "\u200D";
const NUKTA = "\u09BC";
const YA = "\u09AF";

/**
 * Canonical form used for every comparison.
 * NFC, then the same nukta and khanda-ta folds as the Rust core, then joiners removed.
 * ড় ঢ় য় stay decomposed. A bare ত্ is left alone: it is the affix REP pattern.
 */
export function normalize(text: string): string {
  const chars = [...text.normalize("NFC")];
  const zwjFolded: string[] = [];
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === TA && chars[i + 1] === VIRAMA && chars[i + 2] === ZWJ) {
      zwjFolded.push(KHANDA_TA);
      i += 2;
      continue;
    }
    zwjFolded.push(chars[i]);
  }
  const stripped = zwjFolded.filter((ch) => !invisible(ch));
  const khanda: string[] = [];
  for (let i = 0; i < stripped.length; i++) {
    // A bare ত্ is the aff REP pattern; folding it would delete that rule.
    const precededByWord = i > 0 && continuesWord(stripped[i - 1]) && stripped[i - 1] !== VIRAMA;
    const next = stripped[i + 2];
    const endsOrBreaks = !continuesWord(next) || breaksTaConjunct(next);
    if (stripped[i] === TA && stripped[i + 1] === VIRAMA && precededByWord && endsOrBreaks) {
      khanda.push(KHANDA_TA);
      i += 1;
      continue;
    }
    khanda.push(stripped[i]);
  }
  const out: string[] = [];
  for (let i = 0; i < khanda.length; i++) {
    const ch = khanda[i];
    if (ch === VIRAMA && khanda[i + 1] === YA && khanda[i + 2] === NUKTA) {
      out.push(VIRAMA, YA);
      i += 2;
      continue;
    }
    if (ch === NUKTA && out.length > 0 && dropsNukta(out[out.length - 1])) continue;
    out.push(ch);
  }
  return out.join("");
}

// ত্ forms a conjunct only with ত থ ন ব ম য র; old encodings wrote ৎক, ৎপ, ৎস as ত্ক, ত্প, ত্স.
function breaksTaConjunct(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.codePointAt(0) ?? 0;
  return code >= 0x0995 && code <= 0x09b9 && !"তথনবমযর".includes(ch);
}

function invisible(ch: string): boolean {
  const code = ch.codePointAt(0);
  return code === 0x200b || code === 0x200c || code === 0x200d || code === 0xfeff;
}

function continuesWord(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.codePointAt(0);
  if (code === undefined) return false;
  return (
    (code >= 0x0980 && code <= 0x0983) ||
    (code >= 0x0985 && code <= 0x09b9) ||
    (code >= 0x09bc && code <= 0x09c4) ||
    (code >= 0x09c7 && code <= 0x09c8) ||
    (code >= 0x09cb && code <= 0x09ce) ||
    code === 0x09d7 ||
    (code >= 0x09dc && code <= 0x09e3) ||
    (code >= 0x09f0 && code <= 0x09f1) ||
    (code >= 0x09fe && code <= 0x09ff)
  );
}

/** ড ঢ য keep nukta (ড় ঢ় য়). Every other consonant loses it. */
function dropsNukta(ch: string): boolean {
  const code = ch.codePointAt(0);
  if (code === undefined) return false;
  if (code === 0x09a1 || code === 0x09a2 || code === 0x09af) return false;
  return (code >= 0x0995 && code <= 0x09b9) || code === 0x09ce || code === 0x09f0 || code === 0x09f1;
}
