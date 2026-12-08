import type { ChangeSet, Text } from "@codemirror/state";

/** Characters per step of a full count. About 3 ms of tokenizing on a slow phone. */
const STEP = 16_000;
const STEP_BUDGET_MS = 8;
/** How far to look for whitespace around an edit before giving up and counting everything. */
const REACH = 2_000;
/** Edits that touch more text than this are counted from scratch, in steps. */
const LOCAL_LIMIT = 50_000;

const SPACE = /\s/;

export interface WordCounterOptions {
  /** Words in a string. Must never count a word that spans whitespace. */
  count: (text: string) => number;
  onCount: (words: number) => void;
  /** Wait this long after the last edit before counting. */
  delay?: number;
}

/** Small edits re-count the words around the change. Large ones re-count an immutable snapshot in short steps, then catch up. */
export class WordCounter {
  private known: { doc: Text; words: number } | null = null;
  /** Changes from `known.doc`, or from the snapshot being counted, to `latest`. */
  private since: ChangeSet | null = null;
  private latest: Text;
  private job: { doc: Text; pos: number; words: number } | null = null;
  private timer = 0;
  private dead = false;
  private readonly delay: number;
  private readonly options: WordCounterOptions;

  constructor(doc: Text, options: WordCounterOptions) {
    this.options = options;
    this.latest = doc;
    this.delay = options.delay ?? 250;
    this.recount(doc);
  }

  update(changes: ChangeSet, doc: Text): void {
    if (this.dead || changes.empty) return;
    this.latest = doc;
    this.since = this.since ? this.since.compose(changes) : changes;
    if (this.job) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.settle(), this.delay);
  }

  destroy(): void {
    this.dead = true;
    window.clearTimeout(this.timer);
    this.job = null;
  }

  private settle(): void {
    if (this.dead || this.job || !this.known) return;
    const since = this.since;
    this.since = null;
    if (!since) return;
    const delta = localDelta(this.known.doc, this.latest, since, this.options.count);
    if (delta === null) {
      this.recount(this.latest);
      return;
    }
    this.known = { doc: this.latest, words: this.known.words + delta };
    this.options.onCount(this.known.words);
  }

  private recount(doc: Text): void {
    window.clearTimeout(this.timer);
    this.since = null;
    this.job = { doc, pos: 0, words: 0 };
    this.timer = window.setTimeout(() => this.step(), 0);
  }

  private step(): void {
    const job = this.job;
    if (this.dead || !job) return;
    const until = performance.now() + STEP_BUDGET_MS;
    const length = job.doc.length;
    while (job.pos < length) {
      let end = Math.min(length, job.pos + STEP);
      let text = job.doc.sliceString(job.pos, end);
      if (end < length) {
        const cut = lastSpace(text);
        if (cut > 0) {
          text = text.slice(0, cut);
          end = job.pos + cut;
        }
      }
      job.words += this.options.count(text);
      job.pos = end;
      if (performance.now() >= until) break;
    }
    if (job.pos < length) {
      this.timer = window.setTimeout(() => this.step(), 0);
      return;
    }
    this.job = null;
    this.known = { doc: job.doc, words: job.words };
    this.options.onCount(job.words);
    if (this.since) this.settle();
  }
}

function lastSpace(text: string): number {
  for (let i = text.length - 1; i > 0; i -= 1) {
    if (SPACE.test(text[i] ?? "")) return i;
  }
  return -1;
}

/** Words gained by `changes`, counted over the changed span widened to whitespace. Null when that span is too large. */
export function localDelta(
  before: Text,
  after: Text,
  changes: ChangeSet,
  count: (text: string) => number,
): number | null {
  let fromA = -1;
  let toA = 0;
  let toB = 0;
  changes.iterChangedRanges((a, b, _c, d) => {
    if (fromA < 0) fromA = a;
    toA = b;
    toB = d;
  });
  if (fromA < 0) return 0;
  if (toA - fromA + (toB - fromA) > LOCAL_LIMIT) return null;
  // Text before fromA and after toA/toB is identical in both documents, so the same widening applies to both.
  const start = widenBack(before, fromA);
  const tail = widenForward(before, toA);
  if (start === null || tail === null) return null;
  return count(after.sliceString(start, toB + tail)) - count(before.sliceString(start, toA + tail));
}

function widenBack(doc: Text, pos: number): number | null {
  const from = Math.max(0, pos - REACH);
  const text = doc.sliceString(from, pos);
  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (SPACE.test(text[i] ?? "")) return from + i + 1;
  }
  return from === 0 ? 0 : null;
}

/** Characters after `pos` up to the next whitespace. */
function widenForward(doc: Text, pos: number): number | null {
  const to = Math.min(doc.length, pos + REACH);
  const text = doc.sliceString(pos, to);
  for (let i = 0; i < text.length; i += 1) {
    if (SPACE.test(text[i] ?? "")) return i;
  }
  return to === doc.length ? text.length : null;
}
