import type { Flag } from "../shared/protocol.ts";
import type { Range } from "./ranges.ts";

/** One replacement in old-text offsets: `[from, to)` became `inserted` characters. */
export interface Edit {
  from: number;
  to: number;
  inserted: number;
}

/** Flags sorted by `from`, never overlapping. */
export class Marks {
  private items: Flag[] = [];

  get size(): number {
    return this.items.length;
  }

  all(): readonly Flag[] {
    return this.items;
  }

  clear(): void {
    this.items = [];
  }

  /** Index of the first flag ending after `pos`. */
  private firstEndingAfter(pos: number): number {
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((this.items[mid] as Flag).to <= pos) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Shift flags through an edit. A flag the edit touches is dropped: its word changed. */
  map(edit: Edit): void {
    const delta = edit.inserted - (edit.to - edit.from);
    const out: Flag[] = [];
    for (const flag of this.items) {
      if (flag.to < edit.from) out.push(flag);
      else if (flag.from > edit.to) {
        flag.from += delta;
        flag.to += delta;
        out.push(flag);
      }
    }
    this.items = out;
  }

  /** Replace every flag inside `range` with `flags`. */
  replace(range: Range, flags: Flag[]): void {
    const start = this.firstEndingAfter(range.from);
    let end = start;
    while (end < this.items.length && (this.items[end] as Flag).from < range.to) end += 1;
    const fresh = flags
      .filter((flag) => flag.from >= range.from && flag.to <= range.to && flag.from < flag.to)
      .sort((a, b) => a.from - b.from);
    this.items.splice(start, end - start, ...fresh);
  }

  drop(matches: (flag: Flag) => boolean): boolean {
    const before = this.items.length;
    this.items = this.items.filter((flag) => !matches(flag));
    return this.items.length !== before;
  }

  /** Flags overlapping `[from, to)`. */
  between(from: number, to: number): Flag[] {
    const out: Flag[] = [];
    for (let i = this.firstEndingAfter(from); i < this.items.length; i++) {
      const flag = this.items[i] as Flag;
      if (flag.from >= to) break;
      out.push(flag);
    }
    return out;
  }

  /** The flag containing `pos`, counting both edges, so a caret just after a word finds it. */
  at(pos: number): Flag | null {
    const index = this.firstEndingAfter(pos - 1);
    const flag = this.items[index];
    return flag && flag.from <= pos && pos <= flag.to ? flag : null;
  }
}
