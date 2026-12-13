import type { Flag } from "../shared/protocol.ts";
import { Marks, type Edit } from "./marks.ts";
import { coverAfterEdit, mergeRanges, pickChunk, snapDoc, type Range } from "./ranges.ts";

const CHUNK = 8_000;
const TYPING_DELAY = 300;
const COMPOSING_DELAY = 250;

/** What a field type has to provide. Offsets are UTF-16 into the field's plain text. */
export interface Adapter {
  readonly element: HTMLElement;
  readonly composing: boolean;
  length(): number;
  slice(from: number, to: number): string;
  /** Offsets that are on screen, to check first. */
  viewport(): Range;
  /** Draw the current marks. `range` limits the work to what changed, when known. */
  render(range?: Range): void;
  /** The flag drawn under a viewport point. */
  hit(x: number, y: number): Flag | null;
  /** The collapsed caret offset, or null when the selection is elsewhere. */
  caret(): number | null;
  /** Viewport rectangle of a flag, for anchoring the popover. */
  rect(flag: Flag): DOMRect | null;
  /** Replace a flagged word through the page's editor so undo and framework state stay right. */
  replace(flag: Flag, text: string): Promise<boolean>;
  focus(): void;
  destroy(): void;
}

export interface AdapterHooks {
  edited(edits: Edit[] | "reset"): void;
  scrolled(): void;
}

export interface FieldServices {
  check(text: string, strict: boolean): Promise<Flag[]>;
  strict(): boolean;
  ignored(word: string): boolean;
  counted(): void;
  failed(error: unknown): void;
}

export class FieldController implements AdapterHooks {
  readonly marks = new Marks();
  adapter!: Adapter;
  private covered: Range[] = [];
  private version = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private again = false;
  private dead = false;

  constructor(private readonly services: FieldServices) {}

  attach(adapter: Adapter): void {
    this.adapter = adapter;
    this.arm(0);
  }

  get count(): number {
    return this.marks.size;
  }

  edited(edits: Edit[] | "reset"): void {
    if (this.dead) return;
    this.version += 1;
    if (edits === "reset") {
      this.covered = [];
      this.marks.clear();
      this.adapter.render();
    } else {
      let dirty: Range | null = null;
      for (const edit of edits) {
        this.marks.map(edit);
        // One character either side, so a word the edit split or joined is checked whole.
        const touched = { from: Math.max(0, edit.from - 1), to: edit.from + edit.inserted + 1 };
        this.covered = coverAfterEdit(this.covered, edit.from, edit.to, edit.inserted, touched);
        dirty = dirty ? { from: Math.min(dirty.from, touched.from), to: Math.max(dirty.to, touched.to) } : touched;
      }
      if (dirty) this.adapter.render(dirty);
    }
    this.services.counted();
    this.arm(this.adapter.composing ? COMPOSING_DELAY : TYPING_DELAY);
  }

  scrolled(): void {
    if (this.dead || this.running) return;
    if (pickChunk(this.adapter.length(), this.covered, this.adapter.viewport(), CHUNK)) this.arm(80);
  }

  /** Forget every result, e.g. after strict mode or the dictionary changed. */
  recheck(): void {
    this.version += 1;
    this.covered = [];
    this.marks.clear();
    this.adapter.render();
    this.services.counted();
    this.arm(0);
  }

  dropWhere(matches: (flag: Flag) => boolean): void {
    if (this.marks.drop(matches)) {
      this.adapter.render();
      this.services.counted();
    }
  }

  destroy(): void {
    this.dead = true;
    clearTimeout(this.timer);
    this.marks.clear();
    this.adapter.destroy();
  }

  private arm(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  private async run(): Promise<void> {
    if (this.dead) return;
    if (this.adapter.composing) {
      this.arm(COMPOSING_DELAY);
      return;
    }
    if (this.running) {
      this.again = true;
      return;
    }
    const length = this.adapter.length();
    const chunk = pickChunk(length, this.covered, this.adapter.viewport(), CHUNK);
    if (!chunk) return;
    const doc = { length, sliceString: (from: number, to: number) => this.adapter.slice(from, to) };
    const snapped = snapDoc(doc, chunk);
    if (snapped.to <= snapped.from) return;
    // One extra character so the checker sees an abbreviation dot after the slice.
    const text = this.adapter.slice(snapped.from, Math.min(length, snapped.to + 1));
    const seen = this.version;
    this.running = true;
    try {
      const found = await this.services.check(text, this.services.strict());
      if (this.dead) return;
      // The text changed meanwhile; the edit already scheduled the next run.
      if (seen !== this.version) return;
      const fresh = found
        .map((flag) => ({ ...flag, from: flag.from + snapped.from, to: flag.to + snapped.from }))
        .filter((flag) => flag.to <= snapped.to && !this.services.ignored(flag.word));
      this.covered = mergeRanges([...this.covered, snapped]);
      this.marks.replace(snapped, fresh);
      this.adapter.render(snapped);
      this.services.counted();
      if (pickChunk(this.adapter.length(), this.covered, this.adapter.viewport(), CHUNK)) this.again = true;
    } catch (error) {
      if (!this.dead) this.services.failed(error);
    } finally {
      this.running = false;
      if (this.again && !this.dead) {
        this.again = false;
        this.arm(0);
      }
    }
  }
}
