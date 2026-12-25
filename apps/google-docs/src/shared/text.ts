import type { SectionKind } from "./protocol.ts";
// Direct paths keep the WebAssembly glue out of bundles that only need these pure helpers.
export { normalize } from "../../../../packages/bengali-spell-checker/src/normalize.ts";

const CONTEXT = 30;
/** Marks both ends of a node, so a context can require "nothing else is before this word". */
const EDGE = "\u0000";

export const hasBengali = (text: string): boolean => /[\u0985-\u09DF\u09F0\u09F1]/.test(text);

export const sectionKey = (tab: string, kind: SectionKind): string => `${kind}:${tab}`;

/** 53-bit string hash (cyrb53) with the length, so equal prints mean equal text in practice. */
export function fingerprint(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}

export const frame = (text: string): string => EDGE + text + EDGE;

export function contextAt(text: string, start: number, length: number): string {
  return frame(text).slice(Math.max(0, start + 1 - CONTEXT), start + 1 + length + CONTEXT);
}

/** Offset of the word inside its own context. */
export const contextOffset = (start: number): number => Math.min(start + 1, CONTEXT);

/** Offsets of `context` in the framed `text`, overlapping matches included. */
export function occurrences(text: string, context: string): number[] {
  const framed = frame(text);
  const found: number[] = [];
  for (let at = framed.indexOf(context); at !== -1; at = framed.indexOf(context, at + 1)) found.push(at);
  return found;
}

export interface Splice {
  /** First differing offset. */
  at: number;
  remove: number;
  insert: string;
}

/** The smallest single edit from `from` to `to`, so untouched letters keep their own formatting. */
export function splice(from: string, to: string): Splice {
  const shorter = Math.min(from.length, to.length);
  let head = 0;
  while (head < shorter && from[head] === to[head]) head++;
  let tail = 0;
  while (tail < shorter - head && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
  return { at: head, remove: from.length - head - tail, insert: to.slice(head, to.length - tail) };
}
