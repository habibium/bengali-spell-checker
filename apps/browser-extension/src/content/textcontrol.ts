import type { Flag } from "../shared/protocol.ts";
import type { Adapter, AdapterHooks } from "./controller.ts";
import { diff } from "./diff.ts";
import type { Marks } from "./marks.ts";
import type { Range } from "./ranges.ts";
import { covered, visibleRect, type Layer } from "./ui.ts";

export type TextControl = HTMLTextAreaElement | HTMLInputElement;

const COPIED = [
  "direction",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-stretch",
  "font-variant",
  "font-feature-settings",
  "font-variation-settings",
  "font-kerning",
  "font-optical-sizing",
  "font-size-adjust",
  "line-height",
  "letter-spacing",
  "word-spacing",
  "text-transform",
  "text-indent",
  "text-align",
  "text-rendering",
  "tab-size",
  "white-space",
  "word-break",
  "overflow-wrap",
  "hyphens",
  "unicode-bidi",
  "writing-mode",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
] as const;

const BATCH_CHARS = 1_000;

/** Lines of the field's text, one block per line, so an edit re-lays out only the lines it touched. */
class Mirror {
  readonly box: HTMLDivElement;
  readonly content: HTMLDivElement;
  private lines: HTMLDivElement[] = [];
  private starts: number[] = [];
  private signature: string[] = [];
  private styleKey = "";
  /** Lines `[0, attached)` are in the DOM; the rest join a batch per frame. */
  private attached = 0;
  private building = 0;

  constructor(
    private readonly element: TextControl,
    layer: Layer,
    text: string,
  ) {
    this.box = document.createElement("div");
    this.box.className = "box";
    this.content = document.createElement("div");
    this.content.className = "content";
    this.box.append(this.content);
    layer.root.append(this.box);
    this.setText(text);
  }

  private get single(): boolean {
    return this.element instanceof HTMLInputElement;
  }

  setText(text: string): void {
    const parts = this.single ? [text] : text.split("\n");
    this.lines = [];
    this.starts = [];
    this.signature = [];
    let offset = 0;
    for (const part of parts) {
      this.lines.push(this.line(part));
      this.starts.push(offset);
      this.signature.push("");
      offset += part.length + 1;
    }
    this.content.replaceChildren();
    this.attached = 0;
    cancelIdleCallback(this.building);
    this.building = 0;
    this.attach();
  }

  get ready(): boolean {
    return this.attached === this.lines.length;
  }

  /**
   * Shaping Bengali is slow: laying out 300k characters at once blocks the page for over a second.
   * Lines join in small batches during idle time, each laid out there, so typing never waits on them.
   */
  private attach(deadline?: IdleDeadline): void {
    if (this.attached === 0) this.layout();
    do {
      const fragment = document.createDocumentFragment();
      let budget = BATCH_CHARS;
      while (this.attached < this.lines.length && budget > 0) {
        const line = this.lines[this.attached] as HTMLDivElement;
        budget -= (line.textContent?.length ?? 0) + 1;
        fragment.append(line);
        this.attached += 1;
      }
      this.content.append(fragment);
      if (deadline) void this.content.offsetHeight;
    } while (!this.ready && deadline && deadline.timeRemaining() > 4);
    if (this.ready) {
      this.building = 0;
      this.layout();
      return;
    }
    this.building = requestIdleCallback((next) => this.attach(next), { timeout: 1000 });
  }

  private line(text: string): HTMLDivElement {
    const line = document.createElement("div");
    if (text) line.textContent = text;
    else line.append(document.createElement("br"));
    return line;
  }

  /** Index of the line holding `offset`. */
  private lineAt(offset: number): number {
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((this.starts[mid] as number) <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private lineEnd(index: number, length: number): number {
    const next = this.starts[index + 1];
    return next === undefined ? length : next - 1;
  }

  /** Rebuild the lines one edit touched. `text` is the field's new value. */
  edit(from: number, to: number, inserted: number, text: string): void {
    if (this.single) {
      this.setText(text);
      return;
    }
    const first = this.lineAt(from);
    const last = this.lineAt(to);
    const start = this.starts[first] as number;
    const delta = inserted - (to - from);
    const oldEnd = this.lineEnd(last, Number.POSITIVE_INFINITY);
    const newEnd = oldEnd === Number.POSITIVE_INFINITY ? text.length : oldEnd + delta;
    const parts = text.slice(start, newEnd).split("\n");
    const lines: HTMLDivElement[] = [];
    const starts: number[] = [];
    let offset = start;
    for (const part of parts) {
      lines.push(this.line(part));
      starts.push(offset);
      offset += part.length + 1;
    }
    const removed = this.lines.splice(first, last - first + 1, ...lines);
    for (const line of removed) line.remove();
    if (first < this.attached) {
      this.attached += lines.length - (Math.min(last + 1, this.attached) - first);
      const anchor = first + lines.length < this.attached ? (this.lines[first + lines.length] as HTMLDivElement) : null;
      for (const line of lines) this.content.insertBefore(line, anchor);
    }
    this.starts.splice(first, last - first + 1, ...starts);
    this.signature.splice(first, last - first + 1, ...lines.map(() => ""));
    for (let i = first + lines.length; i < this.starts.length; i++) this.starts[i] = (this.starts[i] as number) + delta;
  }

  /** Redraw the marks of the lines overlapping `range`, or of every line. */
  paint(marks: Marks, text: string, range?: Range): void {
    const first = range ? this.lineAt(range.from) : 0;
    const last = range ? this.lineAt(Math.max(range.from, range.to)) : this.lines.length - 1;
    for (let i = first; i <= last; i++) {
      const start = this.starts[i] as number;
      const end = this.lineEnd(i, text.length);
      const flags = marks.between(start, Math.max(end, start + 1)).filter((flag) => flag.from >= start && flag.to <= end);
      const signature = flags.map((flag) => `${flag.from - start}:${flag.to - start}:${flag.kind}`).join(",");
      if (signature === this.signature[i]) continue;
      this.signature[i] = signature;
      const line = this.lines[i] as HTMLDivElement;
      const lineText = text.slice(start, end);
      if (flags.length === 0) {
        if (lineText) line.textContent = lineText;
        else line.replaceChildren(document.createElement("br"));
        continue;
      }
      const fragment = document.createDocumentFragment();
      let cursor = start;
      for (const flag of flags) {
        if (flag.from > cursor) fragment.append(text.slice(cursor, flag.from));
        const span = document.createElement("span");
        span.className = flag.kind === "variant" ? "mark variant" : "mark";
        span.dataset.from = String(flag.from - start);
        span.textContent = text.slice(flag.from, flag.to);
        fragment.append(span);
        cursor = flag.to;
      }
      if (end > cursor) fragment.append(text.slice(cursor, end));
      line.replaceChildren(fragment);
    }
  }

  /** Match the field's box, font and scroll position. */
  layout(): void {
    const element = this.element;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const visible = rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" ? visibleRect(element, rect) : null;
    const box = this.box.style;
    // Hidden, not display:none, so lines added while building are laid out batch by batch.
    box.visibility = this.ready && visible && !covered(element, visible) ? "visible" : "hidden";
    if (!visible) return;
    const left = rect.left + element.clientLeft;
    const top = rect.top + element.clientTop;
    box.left = `${left}px`;
    box.top = `${top}px`;
    box.width = `${element.clientWidth}px`;
    box.height = `${element.clientHeight}px`;
    const clip = [
      Math.max(0, visible.top - top),
      Math.max(0, left + element.clientWidth - visible.right),
      Math.max(0, top + element.clientHeight - visible.bottom),
      Math.max(0, visible.left - left),
    ];
    box.clipPath = clip.some((value) => value > 0) ? `inset(${clip.map((value) => `${value}px`).join(" ")})` : "";

    const key = COPIED.map((name) => style.getPropertyValue(name)).join("|") + `|${element.clientWidth}`;
    if (key !== this.styleKey) {
      this.styleKey = key;
      const content = this.content.style;
      for (const name of COPIED) content.setProperty(name, style.getPropertyValue(name));
      if (this.single) {
        content.whiteSpace = "pre";
        content.height = `${element.clientHeight}px`;
        content.display = "flex";
        content.alignItems = "center";
        content.minWidth = `${element.clientWidth}px`;
        content.width = "max-content";
      } else {
        content.width = `${element.clientWidth}px`;
      }
    }
    this.scroll();
  }

  scroll(): void {
    this.content.style.transform = `translate(${-this.element.scrollLeft}px, ${-this.element.scrollTop}px)`;
  }

  /** Offset of the flag under a viewport point. */
  hit(x: number, y: number): number | null {
    if (this.box.style.visibility !== "visible" || this.lines.length === 0) return null;
    let lo = 0;
    let hi = this.lines.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((this.lines[mid] as HTMLDivElement).getBoundingClientRect().bottom < y) lo = mid + 1;
      else hi = mid;
    }
    for (let index = Math.max(0, lo - 1); index <= Math.min(this.lines.length - 1, lo + 1); index++) {
      for (const span of (this.lines[index] as HTMLDivElement).querySelectorAll<HTMLSpanElement>(".mark")) {
        for (const rect of span.getClientRects()) {
          // The squiggle hangs a few pixels under the glyph box.
          if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom + 4) {
            return (this.starts[index] as number) + Number(span.dataset.from);
          }
        }
      }
    }
    return null;
  }

  rect(flag: Flag): DOMRect | null {
    const index = this.lineAt(flag.from);
    const start = this.starts[index] as number;
    const span = this.lines[index]?.querySelector<HTMLSpanElement>(`.mark[data-from="${flag.from - start}"]`);
    return span?.getClientRects()[0] ?? null;
  }

  destroy(): void {
    cancelIdleCallback(this.building);
    this.box.remove();
  }
}

const POLL_MS = 400;

/** `<textarea>` and text `<input>`: underlines drawn on a transparent copy of the text laid over the field. */
export class TextControlAdapter implements Adapter {
  private text: string;
  private mirror: Mirror | null = null;
  private composingNow = false;
  private readonly resize: ResizeObserver;
  private readonly poll: ReturnType<typeof setInterval>;
  private readonly abort = new AbortController();
  private frame = 0;
  /** Visible share of the scroll height, read in a frame callback so timers never force layout. */
  private fraction: { start: number; end: number } | null = null;
  private measureFrame = 0;

  constructor(
    readonly element: TextControl,
    private readonly hooks: AdapterHooks,
    private readonly marks: Marks,
    private readonly layer: Layer,
  ) {
    this.text = element.value;
    this.measureSoon();
    const signal = this.abort.signal;
    const sync = () => this.sync();
    element.addEventListener("input", sync, { signal });
    element.addEventListener("change", sync, { signal });
    element.addEventListener("focus", sync, { signal });
    element.addEventListener("blur", sync, { signal });
    element.addEventListener("compositionstart", () => (this.composingNow = true), { signal });
    element.addEventListener("compositionend", () => {
      this.composingNow = false;
      this.sync();
    }, { signal });
    element.addEventListener(
      "scroll",
      () => {
        this.mirror?.scroll();
        this.measureSoon();
        this.hooks.scrolled();
      },
      { signal, passive: true },
    );
    addEventListener("scroll", () => this.layoutNow(), { signal, passive: true, capture: true });
    addEventListener("resize", () => this.layoutNow(), { signal, passive: true });
    this.resize = new ResizeObserver(() => this.layoutNow());
    this.resize.observe(element);
    // Pages also set `value` from script (a chat box clearing after send), which fires no event.
    this.poll = setInterval(() => {
      this.sync();
      this.layoutSoon();
    }, POLL_MS);
  }

  get composing(): boolean {
    return this.composingNow;
  }

  private sync(): void {
    const value = this.element.value;
    if (value === this.text) return;
    const caret = this.element.selectionEnd ?? undefined;
    const edit = diff(this.text, value, caret);
    this.text = value;
    this.measureSoon();
    if (!edit) return;
    this.mirror?.edit(edit.from, edit.to, edit.inserted, value);
    this.hooks.edited([edit]);
  }

  private layoutNow(): void {
    this.mirror?.layout();
  }

  private layoutSoon(): void {
    if (!this.mirror || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.mirror?.layout();
    });
  }

  length(): number {
    return this.text.length;
  }

  slice(from: number, to: number): string {
    return this.text.slice(from, to);
  }

  private measureSoon(): void {
    if (this.measureFrame) return;
    this.measureFrame = requestAnimationFrame(() => {
      this.measureFrame = 0;
      const element = this.element;
      const { scrollTop, scrollHeight, clientHeight } = element;
      this.fraction =
        element instanceof HTMLInputElement || scrollHeight <= clientHeight
          ? { start: 0, end: 1 }
          : { start: scrollTop / scrollHeight, end: (scrollTop + clientHeight) / scrollHeight };
    });
  }

  viewport(): Range {
    const length = this.text.length;
    if (!this.fraction) {
      const caret = this.element.selectionEnd ?? length;
      return { from: Math.max(0, caret - 4000), to: Math.min(length, caret + 4000) };
    }
    const { start, end } = this.fraction;
    return { from: Math.max(0, Math.floor(start * length) - 2000), to: Math.min(length, Math.ceil(end * length) + 2000) };
  }


  render(range?: Range): void {
    if (!this.mirror) {
      if (this.marks.size === 0) return;
      this.mirror = new Mirror(this.element, this.layer, this.text);
      this.mirror.layout();
      range = undefined;
    }
    this.mirror.paint(this.marks, this.text, range);
  }

  hit(x: number, y: number): Flag | null {
    const offset = this.mirror?.hit(x, y);
    return offset == null ? null : this.marks.at(offset);
  }

  caret(): number | null {
    const { selectionStart, selectionEnd } = this.element;
    if (selectionStart === null || selectionStart !== selectionEnd) return null;
    return selectionStart;
  }

  rect(flag: Flag): DOMRect | null {
    return this.mirror?.rect(flag) ?? null;
  }

  async replace(flag: Flag, text: string): Promise<boolean> {
    const element = this.element;
    this.sync();
    if (this.text.slice(flag.from, flag.to) !== flag.word) return false;
    element.focus({ preventScroll: true });
    element.setSelectionRange(flag.from, flag.to);
    const done = () => {
      this.sync();
      return this.text.slice(flag.from, flag.from + text.length) === text;
    };
    // execCommand goes through the browser's editing path: native undo works and frameworks see a normal input event.
    if (document.execCommand("insertText", false, text) && done()) return true;
    if (this.text.slice(flag.from, flag.to) !== flag.word) return done();
    element.setRangeText(text, flag.from, flag.to, "end");
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: text }));
    return done();
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  destroy(): void {
    this.abort.abort();
    this.resize.disconnect();
    clearInterval(this.poll);
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.measureFrame);
    this.mirror?.destroy();
    this.mirror = null;
  }
}
