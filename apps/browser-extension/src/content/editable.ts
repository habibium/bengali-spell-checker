import type { Flag, FlagKind } from "../shared/protocol.ts";
import type { Adapter, AdapterHooks } from "./controller.ts";
import { diff } from "./diff.ts";
import type { Edit, Marks } from "./marks.ts";
import type { Range as TextRange } from "./ranges.ts";
import { ensureHighlightStyle, HIGHLIGHT_ERROR, HIGHLIGHT_VARIANT, visibleRect, type Layer } from "./ui.ts";

const BLOCK_TAGS = new Set([
  "address", "article", "aside", "blockquote", "caption", "dd", "details", "dialog", "div", "dl", "dt",
  "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header",
  "hr", "li", "main", "nav", "ol", "p", "pre", "section", "summary", "table", "tbody", "td", "tfoot",
  "th", "thead", "tr", "ul",
]);
const SKIP_TAGS = new Set(["script", "style", "template", "noscript", "head"]);
const ATOMIC_TAGS = new Set(["img", "svg", "video", "audio", "iframe", "canvas", "object", "embed", "math", "input", "textarea", "select", "button"]);
/** Stands in for an image or a non-editable chip so words on either side stay apart. */
const OBJECT = "￼";

/** The text of one child of the editing root, with where each text node starts in it. */
interface Block {
  node: Node;
  text: string;
  nodes: Text[];
  starts: number[];
}

function extract(node: Node): Block {
  const parts: string[] = [];
  const nodes: Text[] = [];
  const starts: number[] = [];
  let length = 0;
  let last = "";
  const push = (text: string) => {
    parts.push(text);
    length += text.length;
    last = text[text.length - 1] ?? last;
  };
  const separate = () => {
    if (last !== "\n") push("\n");
  };
  const visit = (current: Node) => {
    if (current.nodeType === Node.TEXT_NODE) {
      const text = (current as Text).data;
      if (!text) return;
      nodes.push(current as Text);
      starts.push(length);
      push(text);
      return;
    }
    if (current.nodeType !== Node.ELEMENT_NODE) return;
    const element = current as Element;
    const tag = element.localName;
    if (SKIP_TAGS.has(tag)) return;
    if (tag === "br") {
      push("\n");
      return;
    }
    if (ATOMIC_TAGS.has(tag) || element.getAttribute("contenteditable") === "false") {
      push(OBJECT);
      return;
    }
    const block = BLOCK_TAGS.has(tag);
    if (block) separate();
    for (let child = element.firstChild; child; child = child.nextSibling) visit(child);
    if (block) separate();
  };
  visit(node);
  return { node, text: parts.join(""), nodes, starts };
}

function sameText(a: Block | undefined, b: Block | undefined): boolean {
  return !!a && !!b && (a === b || (a.node === b.node && a.text === b.text));
}

/** Highlight ranges for every editable field in this document or shadow root. */
export interface Painter {
  set(owner: object, items: { range: AbstractRange; kind: FlagKind }[]): void;
  clear(owner: object): void;
}

export class HighlightPainter implements Painter {
  private readonly error = new Highlight();
  private readonly variant = new Highlight();
  private readonly owned = new Map<object, { range: AbstractRange; kind: FlagKind }[]>();

  constructor() {
    this.variant.priority = 0;
    this.error.priority = 1;
    CSS.highlights.set(HIGHLIGHT_ERROR, this.error);
    CSS.highlights.set(HIGHLIGHT_VARIANT, this.variant);
  }

  static supported(): boolean {
    return typeof Highlight === "function" && typeof CSS !== "undefined" && "highlights" in CSS;
  }

  set(owner: object, items: { range: AbstractRange; kind: FlagKind }[]): void {
    this.clear(owner);
    for (const item of items) (item.kind === "variant" ? this.variant : this.error).add(item.range);
    this.owned.set(owner, items);
  }

  clear(owner: object): void {
    for (const item of this.owned.get(owner) ?? []) {
      (item.kind === "variant" ? this.variant : this.error).delete(item.range);
    }
    this.owned.delete(owner);
  }

  dispose(): void {
    CSS.highlights.delete(HIGHLIGHT_ERROR);
    CSS.highlights.delete(HIGHLIGHT_VARIANT);
  }
}

/** For browsers without the Custom Highlight API: squiggles drawn from range rectangles. */
export class SquigglePainter implements Painter {
  private readonly owned = new Map<object, HTMLElement[]>();

  constructor(private readonly layer: Layer) {}

  set(owner: object, items: { range: AbstractRange; kind: FlagKind }[], clip?: DOMRect | null): void {
    this.clear(owner);
    const drawn: HTMLElement[] = [];
    if (clip) {
      for (const item of items) {
        if (!(item.range instanceof Range)) continue;
        for (const rect of item.range.getClientRects()) {
          const bottom = rect.bottom - 1;
          if (rect.right < clip.left || rect.left > clip.right || bottom < clip.top || bottom > clip.bottom) continue;
          const line = document.createElement("div");
          line.className = "squiggle";
          line.style.cssText = `left:${rect.left}px;top:${bottom}px;width:${rect.width}px;--c:${item.kind === "variant" ? "#e8710a" : "#d93025"}`;
          drawn.push(line);
        }
      }
    }
    this.layer.root.append(...drawn);
    this.owned.set(owner, drawn);
  }

  clear(owner: object): void {
    for (const line of this.owned.get(owner) ?? []) line.remove();
    this.owned.delete(owner);
  }
}

const MARGIN_SCREENS = 1;

/** `contenteditable` hosts, including rich editors: underlines are Custom Highlights, so the page's DOM is never touched. */
export class EditableAdapter implements Adapter {
  private blocks: Block[] = [];
  private offsets: number[] = [];
  private index = new Map<Block, number>();
  private byNode = new Map<Node, Block>();
  private total = 0;
  private readonly observer: MutationObserver;
  private readonly abort = new AbortController();
  private composingNow = false;
  private drawn: { range: globalThis.Range; flag: Flag }[] = [];
  private seen: TextRange = { from: 0, to: 0 };
  private frame = 0;

  constructor(
    readonly element: HTMLElement,
    private readonly hooks: AdapterHooks,
    private readonly marks: Marks,
    private readonly painter: Painter,
  ) {
    this.style();
    this.setBlocks(Array.from(element.childNodes, (node) => extract(node)));
    this.observer = new MutationObserver((records) => this.mutated(records));
    this.observer.observe(element, { childList: true, characterData: true, subtree: true });
    const signal = this.abort.signal;
    element.addEventListener("compositionstart", () => (this.composingNow = true), { signal });
    element.addEventListener("compositionend", () => (this.composingNow = false), { signal });
    const moved = () => {
      this.draw();
      this.hooks.scrolled();
    };
    addEventListener("scroll", moved, { signal, passive: true, capture: true });
    addEventListener("resize", moved, { signal, passive: true });
  }

  get composing(): boolean {
    return this.composingNow;
  }

  private style(): void {
    if (!(this.painter instanceof HighlightPainter)) return;
    const scope = this.element.getRootNode();
    ensureHighlightStyle(scope instanceof ShadowRoot ? scope : document);
  }

  private setBlocks(blocks: Block[]): void {
    this.blocks = blocks;
    this.offsets = new Array<number>(blocks.length);
    this.index.clear();
    this.byNode.clear();
    let offset = 0;
    blocks.forEach((block, i) => {
      this.offsets[i] = offset;
      this.index.set(block, i);
      this.byNode.set(block.node, block);
      offset += block.text.length;
    });
    this.total = offset;
  }

  private topLevel(node: Node): Node | null {
    let current: Node | null = node;
    while (current && current.parentNode !== this.element) current = current.parentNode;
    return current;
  }

  /** Apply pending mutations now, e.g. before reading the text right after an edit. */
  flush(): void {
    const records = this.observer.takeRecords();
    if (records.length > 0) this.mutated(records);
  }

  private mutated(records: MutationRecord[]): void {
    let rootChanged = false;
    const dirty = new Set<Node>();
    for (const record of records) {
      if (record.target === this.element) {
        rootChanged = true;
        continue;
      }
      const top = this.topLevel(record.target);
      if (top) dirty.add(top);
    }
    if (!rootChanged && dirty.size === 0) return;
    const before = this.blocks;
    const fresh = (node: Node) => (dirty.has(node) || !this.byNode.has(node) ? extract(node) : (this.byNode.get(node) as Block));
    const after = rootChanged ? Array.from(this.element.childNodes, fresh) : before.map((block) => fresh(block.node));

    let head = 0;
    while (head < before.length && head < after.length && sameText(before[head], after[head])) head += 1;
    let tail = 0;
    while (
      tail < before.length - head &&
      tail < after.length - head &&
      sameText(before[before.length - 1 - tail], after[after.length - 1 - tail])
    ) {
      tail += 1;
    }
    const from = head < before.length ? (this.offsets[head] as number) : this.total;
    const oldText = before.slice(head, before.length - tail).map((block) => block.text).join("");
    const newText = after.slice(head, after.length - tail).map((block) => block.text).join("");
    this.setBlocks(after);
    const change = diff(oldText, newText);
    if (!change) {
      this.draw();
      return;
    }
    const edit: Edit = { from: from + change.from, to: from + change.to, inserted: change.inserted };
    this.hooks.edited([edit]);
  }

  length(): number {
    return this.total;
  }

  private blockAt(offset: number, end: boolean): number {
    let lo = 0;
    let hi = this.blocks.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      const start = this.offsets[mid] as number;
      if (start < offset || (!end && start === offset)) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  slice(from: number, to: number): string {
    if (to <= from || this.blocks.length === 0) return "";
    const parts: string[] = [];
    for (let i = this.blockAt(from, false); i < this.blocks.length; i++) {
      const start = this.offsets[i] as number;
      if (start >= to) break;
      const text = (this.blocks[i] as Block).text;
      parts.push(text.slice(Math.max(0, from - start), Math.min(text.length, to - start)));
    }
    return parts.join("");
  }

  /** DOM position for a text offset. `end` prefers the node a word ends in over the one after it. */
  private position(offset: number, end: boolean): { node: Text; offset: number } | null {
    if (this.blocks.length === 0) return null;
    const b = this.blockAt(offset, end);
    const block = this.blocks[b] as Block;
    const local = offset - (this.offsets[b] as number);
    let lo = 0;
    let hi = block.starts.length - 1;
    if (hi < 0) return null;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      const start = block.starts[mid] as number;
      if (start < local || (!end && start === local)) lo = mid;
      else hi = mid - 1;
    }
    const node = block.nodes[lo] as Text;
    const within = local - (block.starts[lo] as number);
    if (within < 0 || within > node.data.length) return null;
    return { node, offset: within };
  }

  private domRange(flag: Flag): globalThis.Range | null {
    const start = this.position(flag.from, false);
    const end = this.position(flag.to, true);
    if (!start || !end || !start.node.isConnected || !end.node.isConnected) return null;
    const range = document.createRange();
    try {
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
    } catch {
      return null;
    }
    return range;
  }

  private offsetOf(node: Node, offset: number): number | null {
    if (node.nodeType !== Node.TEXT_NODE) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const child = node.childNodes[offset];
      if (child) {
        if (child.nodeType === Node.TEXT_NODE) return this.offsetOf(child, 0);
        walker.currentNode = child;
        const text = child.firstChild ? walker.nextNode() : null;
        return text ? this.offsetOf(text, 0) : null;
      }
      let lastText: Node | null = null;
      for (let current = walker.nextNode(); current; current = walker.nextNode()) lastText = current;
      return lastText ? this.offsetOf(lastText, (lastText as Text).data.length) : null;
    }
    const top = this.topLevel(node);
    const block = top ? this.byNode.get(top) : undefined;
    if (!block) return null;
    const k = block.nodes.indexOf(node as Text);
    if (k < 0) return null;
    return (this.offsets[this.index.get(block) as number] as number) + (block.starts[k] as number) + offset;
  }

  viewport(): TextRange {
    return this.seen.to > this.seen.from ? this.seen : { from: 0, to: this.total };
  }

  render(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  /** Rectangle of block `i`, or of the next block with a box: whitespace between paragraphs has none. */
  private blockRect(i: number): DOMRect {
    let rect = new DOMRect();
    for (let j = i; j < Math.min(this.blocks.length, i + 8); j++) {
      const node = (this.blocks[j] as Block).node;
      if (node instanceof Element) rect = node.getBoundingClientRect();
      else {
        const range = document.createRange();
        range.selectNode(node);
        rect = range.getBoundingClientRect();
      }
      if (rect.width > 0 || rect.height > 0) return rect;
    }
    return rect;
  }

  /** Underline only the flags in and around the visible blocks; a huge document stays cheap. */
  private draw(): void {
    this.flush();
    this.style();
    const box = this.element.getBoundingClientRect();
    const clip = visibleRect(this.element, box);
    if (!clip || this.blocks.length === 0) {
      this.drawn = [];
      this.painter.clear(this);
      return;
    }
    const margin = innerHeight * MARGIN_SCREENS;
    let first = 0;
    let last = this.blocks.length - 1;
    if (this.blocks.length > 64) {
      let lo = 0;
      let hi = last;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.blockRect(mid).bottom < clip.top - margin) lo = mid + 1;
        else hi = mid;
      }
      first = lo;
      hi = last;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (this.blockRect(mid).top > clip.bottom + margin) hi = mid - 1;
        else lo = mid;
      }
      last = Math.max(first, lo);
    }
    const from = this.offsets[first] as number;
    const to = (this.offsets[last] as number) + (this.blocks[last] as Block).text.length;
    this.seen = { from, to };
    this.drawn = [];
    for (const flag of this.marks.between(from, to)) {
      const range = this.domRange(flag);
      if (range) this.drawn.push({ range, flag });
    }
    const items = this.drawn.map(({ range, flag }) => ({ range, kind: flag.kind }));
    if (this.painter instanceof SquigglePainter) this.painter.set(this, items, clip);
    else this.painter.set(this, items);
  }

  hit(x: number, y: number): Flag | null {
    for (const { range, flag } of this.drawn) {
      for (const rect of range.getClientRects()) {
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom + 4) return flag;
      }
    }
    return null;
  }

  private selection(): Selection | null {
    const scope = this.element.getRootNode() as Document | (ShadowRoot & { getSelection?: () => Selection | null });
    return ("getSelection" in scope && typeof scope.getSelection === "function" ? scope.getSelection() : null) ?? document.getSelection();
  }

  caret(): number | null {
    const selection = this.selection();
    if (!selection || !selection.isCollapsed || !selection.focusNode) return null;
    if (!this.element.contains(selection.focusNode)) return null;
    this.flush();
    return this.offsetOf(selection.focusNode, selection.focusOffset);
  }

  rect(flag: Flag): DOMRect | null {
    this.flush();
    return this.domRange(flag)?.getClientRects()[0] ?? null;
  }

  async replace(flag: Flag, text: string): Promise<boolean> {
    this.flush();
    if (this.slice(flag.from, flag.to) !== flag.word) return false;
    const range = this.domRange(flag);
    const selection = this.selection();
    if (!range || !selection) return false;
    if (!this.element.contains(document.activeElement) && document.activeElement !== this.element) {
      this.element.focus({ preventScroll: true });
    }
    selection.removeAllRanges();
    selection.addRange(range);
    // Editors such as Lexical read the selection on `selectionchange`, which fires as a separate task.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const done = async () => {
      // Lexical and others reconcile their DOM in a microtask after handling the input.
      await new Promise((resolve) => setTimeout(resolve, 0));
      this.flush();
      return this.slice(flag.from, flag.from + text.length) === text;
    };
    const handled = document.execCommand("insertText", false, text);
    if (await done()) return true;
    if (handled || this.slice(flag.from, flag.to) !== flag.word) return false;
    // Some editors only take input through their paste handler.
    const data = new DataTransfer();
    data.setData("text/plain", text);
    const current = this.domRange(flag);
    if (current) {
      selection.removeAllRanges();
      selection.addRange(current);
    }
    this.element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    return done();
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  destroy(): void {
    this.abort.abort();
    this.observer.disconnect();
    cancelAnimationFrame(this.frame);
    this.painter.clear(this);
    this.drawn = [];
  }
}
