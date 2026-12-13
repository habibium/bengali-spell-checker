import type { Edit } from "./marks.ts";

const BLOCK = 4096;

function commonPrefix(a: string, b: string, limit: number): number {
  let n = 0;
  // Native substring equality is a memcmp, far faster than a char loop on megabyte strings.
  while (n + BLOCK <= limit && a.slice(n, n + BLOCK) === b.slice(n, n + BLOCK)) n += BLOCK;
  while (n < limit && a.charCodeAt(n) === b.charCodeAt(n)) n += 1;
  return n;
}

function commonSuffix(a: string, b: string, limit: number): number {
  let n = 0;
  while (n + BLOCK <= limit && a.slice(a.length - n - BLOCK, a.length - n) === b.slice(b.length - n - BLOCK, b.length - n)) {
    n += BLOCK;
  }
  while (n < limit && a.charCodeAt(a.length - 1 - n) === b.charCodeAt(b.length - 1 - n)) n += 1;
  return n;
}

/**
 * The single replacement that turns `before` into `after`. `caret` is where the selection ended up,
 * which lets ordinary typing skip the scan: the change almost always ends there.
 */
export function diff(before: string, after: string, caret?: number): Edit | null {
  if (before === after) return null;
  const delta = after.length - before.length;
  if (caret !== undefined && delta > 0 && caret >= delta && caret <= after.length) {
    const from = caret - delta;
    if (before.slice(0, from) === after.slice(0, from) && before.slice(from) === after.slice(caret)) {
      return { from, to: from, inserted: delta };
    }
  }
  if (caret !== undefined && delta < 0 && caret >= 0 && caret <= after.length) {
    if (before.slice(0, caret) === after.slice(0, caret) && before.slice(caret - delta) === after.slice(caret)) {
      return { from: caret, to: caret - delta, inserted: 0 };
    }
  }
  const limit = Math.min(before.length, after.length);
  const prefix = commonPrefix(before, after, limit);
  const suffix = commonSuffix(before, after, limit - prefix);
  return { from: prefix, to: before.length - suffix, inserted: after.length - suffix - prefix };
}
