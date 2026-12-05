import type { Flag } from "./protocol.ts";

export interface Range {
  from: number;
  to: number;
}

const WORD = /[0-9\u0980-\u09F1\u09FF\u200C\u200D]/;

export function isWordChar(char: string): boolean {
  return WORD.test(char);
}

/** Extend a slice so it starts and ends on word boundaries. The checker tokens on those boundaries. */
export function snapRange(text: string, range: Range): Range {
  let from = Math.max(0, Math.min(range.from, text.length));
  let to = Math.max(from, Math.min(range.to, text.length));
  if (from > 0 && isWordChar(text[from - 1] ?? "") && isWordChar(text[from] ?? "")) {
    while (from > 0 && isWordChar(text[from - 1] ?? "")) from -= 1;
  }
  if (to < text.length && to > from && isWordChar(text[to - 1] ?? "") && isWordChar(text[to] ?? "")) {
    while (to < text.length && isWordChar(text[to] ?? "")) to += 1;
  }
  return { from, to };
}

export function expandToLines(text: string, from: number, to: number): Range {
  const start = text.lastIndexOf("\n", Math.max(0, from - 1)) + 1;
  const endIndex = text.indexOf("\n", Math.min(Math.max(to, from), text.length));
  const end = endIndex === -1 ? text.length : endIndex;
  return { from: start, to: Math.max(end, Math.min(to, text.length)) };
}

export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = ranges
    .filter((range) => range.to > range.from)
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const out: Range[] = [];
  for (const range of sorted) {
    const last = out[out.length - 1];
    if (!last || range.from > last.to) out.push({ from: range.from, to: range.to });
    else last.to = Math.max(last.to, range.to);
  }
  return out;
}

export function gaps(length: number, covered: Range[]): Range[] {
  const merged = mergeRanges(
    covered
      .filter((range) => range.from < length && range.to > 0)
      .map((range) => ({ from: Math.max(0, range.from), to: Math.min(length, range.to) })),
  );
  const out: Range[] = [];
  let cursor = 0;
  for (const range of merged) {
    if (range.from > cursor) out.push({ from: cursor, to: range.from });
    cursor = Math.max(cursor, range.to);
  }
  if (cursor < length) out.push({ from: cursor, to: length });
  return out;
}

export function subtract(covered: Range[], cut: Range): Range[] {
  if (cut.to <= cut.from) return covered;
  const out: Range[] = [];
  for (const range of covered) {
    if (range.to <= cut.from || range.from >= cut.to) out.push(range);
    else {
      if (range.from < cut.from) out.push({ from: range.from, to: cut.from });
      if (range.to > cut.to) out.push({ from: cut.to, to: range.to });
    }
  }
  return out.filter((range) => range.to > range.from);
}

function mapRanges(ranges: Range[], from: number, to: number, inserted: number): Range[] {
  const delta = inserted - (to - from);
  const out: Range[] = [];
  for (const range of ranges) {
    if (range.to <= from) out.push(range);
    else if (range.from >= to) out.push({ from: range.from + delta, to: range.to + delta });
    else {
      if (range.from < from) out.push({ from: range.from, to: from });
      if (range.to > to) out.push({ from: from + inserted, to: range.to + delta });
    }
  }
  return out.filter((range) => range.to > range.from);
}

/** Map flags through one replacement and drop any flag on the edited lines so they are checked again. */
export function afterEdit(
  flags: Flag[],
  covered: Range[],
  from: number,
  to: number,
  inserted: string,
  newText: string,
): { flags: Flag[]; covered: Range[] } {
  const oldLength = newText.length - inserted.length + (to - from);
  if (from === 0 && to === oldLength) return { flags: [], covered: [] };
  const delta = inserted.length - (to - from);
  const shifted: Flag[] = [];
  for (const flag of flags) {
    if (flag.to <= from) shifted.push(flag);
    else if (flag.from >= to) shifted.push({ ...flag, from: flag.from + delta, to: flag.to + delta });
  }
  const dirty = expandToLines(newText, from, from + inserted.length);
  const nextFlags = shifted.filter(
    (flag) => flag.to <= dirty.from || flag.from >= dirty.to,
  );
  const nextCovered = subtract(mapRanges(covered, from, to, inserted.length), dirty);
  return {
    flags: nextFlags.filter((flag) => flag.from >= 0 && flag.to <= newText.length && flag.from < flag.to),
    covered: nextCovered.filter((range) => range.from >= 0 && range.to <= newText.length),
  };
}

/** Prefer an uncovered slice inside the viewport, otherwise the next uncovered slice. */
export function pickChunk(length: number, covered: Range[], viewport: Range, limit: number): Range | null {
  const open = gaps(length, covered);
  if (open.length === 0 || limit <= 0) return null;
  for (const gap of open) {
    const from = Math.max(gap.from, viewport.from);
    const to = Math.min(gap.to, viewport.to);
    if (to > from) return { from, to: Math.min(to, from + limit) };
  }
  const first = open[0];
  if (!first) return null;
  return { from: first.from, to: Math.min(first.to, first.from + limit) };
}

export function replaceFlags(flags: Flag[], range: Range, fresh: Flag[]): Flag[] {
  return [
    ...flags.filter((flag) => flag.to <= range.from || flag.from >= range.to),
    ...fresh,
  ].sort((a, b) => a.from - b.from || a.to - b.to);
}

export function markAt(flags: Flag[], pos: number): Flag | null {
  return (
    flags.find((flag) => pos > flag.from && pos < flag.to) ??
    flags.find((flag) => pos === flag.from) ??
    flags.find((flag) => pos === flag.to) ??
    null
  );
}
