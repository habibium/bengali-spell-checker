/**
 * An in-memory DocumentApp with the parts the add-on uses, as documented at
 * https://developers.google.com/apps-script/reference/document. It is strict where Apps Script is:
 * children come back as plain Elements that must be cast, ranges are end-inclusive, and offsets are checked.
 */

export type Attributes = Record<string, string | number | boolean | null>;

const NAMES = [
  "FONT_FAMILY",
  "FONT_SIZE",
  "BOLD",
  "ITALIC",
  "UNDERLINE",
  "STRIKETHROUGH",
  "FOREGROUND_COLOR",
  "BACKGROUND_COLOR",
  "LINK_URL",
];
const PLAIN: Attributes = Object.fromEntries(NAMES.map((name) => [name, null]));

class EnumValue {
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
  toString(): string {
    return this.name;
  }
}

const enumOf = <K extends string>(...names: K[]) =>
  Object.fromEntries(names.map((name) => [name, new EnumValue(name)])) as Record<K, EnumValue>;

const ElementType = enumOf(
  "BODY_SECTION",
  "HEADER_SECTION",
  "FOOTER_SECTION",
  "FOOTNOTE_SECTION",
  "FOOTNOTE",
  "PARAGRAPH",
  "LIST_ITEM",
  "TABLE",
  "TABLE_ROW",
  "TABLE_CELL",
  "TABLE_OF_CONTENTS",
  "EQUATION",
  "TEXT",
  "INLINE_IMAGE",
  "PAGE_BREAK",
  "UNSUPPORTED",
);
type TypeName = keyof typeof ElementType;
const TextAlignment = enumOf("NORMAL", "SUBSCRIPT", "SUPERSCRIPT");
const TabType = enumOf("DOCUMENT_TAB");

const CASTS: Partial<Record<TypeName, string>> = {
  PARAGRAPH: "asParagraph",
  LIST_ITEM: "asListItem",
  TABLE: "asTable",
  TABLE_ROW: "asTableRow",
  TABLE_CELL: "asTableCell",
  TABLE_OF_CONTENTS: "asTableOfContents",
  EQUATION: "asEquation",
  TEXT: "asText",
};

export interface World {
  /** What text inserted by a script looks like before the script formats it. Docs does not document this. */
  inserted: "previous" | "plain";
  readOnly: boolean;
  /** DocumentApp calls so far. Each one is slow in the real service. */
  calls: number;
  selection: { tab: string; text: string; start: number; end: number } | null;
}

interface Char {
  ch: string;
  attributes: Attributes;
  alignment: EnumValue | null;
}

export class Node {
  readonly type: TypeName;
  readonly children: Node[];
  world!: World;
  parent: Node | null = null;

  constructor(type: TypeName, children: Node[] = []) {
    this.type = type;
    this.children = children;
  }

  attach(world: World, parent: Node | null): this {
    this.world = world;
    this.parent = parent;
    for (const child of this.children) child.attach(world, this);
    return this;
  }

  get text(): string {
    const separator = ["PARAGRAPH", "LIST_ITEM"].includes(this.type) ? "" : "\n";
    return this.children.map((child) => child.text).join(separator);
  }

  /** What getChild returns: only what the Element interface has. */
  asElement(): object {
    const element: Record<string, unknown> = { getType: () => this.count(ElementType[this.type]) };
    for (const cast of Object.values(CASTS)) {
      element[cast] = () => {
        if (CASTS[this.type] !== cast) throw new Error(`Exception: ${this.type} cannot be cast with ${cast}`);
        return this.count(this.asSelf());
      };
    }
    return element;
  }

  asSelf(): object {
    return {
      getType: () => this.count(ElementType[this.type]),
      getNumChildren: () => this.count(this.children.length),
      getChild: (index: number) => {
        const child = this.children[index];
        if (!child) throw new Error(`Exception: Child index (${index}) must be less than ${this.children.length}`);
        return this.count(child.asElement());
      },
      getText: () => this.count(this.text),
    };
  }

  protected count<T>(value: T): T {
    this.world.calls++;
    return value;
  }
}

export class TextRun extends Node {
  chars: Char[];

  constructor(runs: Run[]) {
    super("TEXT");
    this.chars = runs.flatMap((run) => {
      const { text, alignment = null, ...attributes } = typeof run === "string" ? { text: run } : run;
      const look = { ...PLAIN, ...attributes };
      return text.split("").map((ch) => ({ ch, attributes: look, alignment: alignment && TextAlignment[alignment] }));
    });
  }

  override get text(): string {
    return this.chars.map(({ ch }) => ch).join("");
  }

  /** The text split where the formatting changes, for assertions. */
  runs(): { text: string; look: Attributes }[] {
    const out: { text: string; look: Attributes }[] = [];
    let last = "";
    for (const { ch, attributes, alignment } of this.chars) {
      const set = Object.entries(attributes).filter(([, value]) => value !== null);
      const look: Attributes = Object.fromEntries(set);
      if (alignment && alignment !== TextAlignment.NORMAL) look.alignment = alignment.name;
      const key = JSON.stringify(look);
      if (key === last && out.length > 0) out[out.length - 1].text += ch;
      else out.push({ text: ch, look });
      last = key;
    }
    return out;
  }

  override asSelf(): object {
    const self: object = {
      getType: () => this.count(ElementType.TEXT),
      getText: () => this.count(this.text),
      getAttributes: (offset: number) => this.count({ ...this.at(offset).attributes }),
      getTextAlignment: (offset: number) => this.count(this.at(offset).alignment),
      setAttributes: (from: number, to: number, attributes: Attributes) => {
        this.write();
        for (const char of this.slice(from, to)) char.attributes = { ...char.attributes, ...attributes };
        return this.count(self);
      },
      setTextAlignment: (from: number, to: number, alignment: EnumValue) => {
        this.write();
        for (const char of this.slice(from, to)) char.alignment = alignment;
        return this.count(self);
      },
      insertText: (offset: number, text: string) => {
        this.write();
        if (offset < 0 || offset > this.chars.length) throw new Error(`Exception: Index (${offset}) is out of range`);
        const near = this.chars[Math.max(0, offset - 1)];
        const look =
          this.world.inserted === "previous" && near
            ? { attributes: near.attributes, alignment: near.alignment }
            : { attributes: PLAIN, alignment: null };
        this.chars.splice(offset, 0, ...text.split("").map((ch) => ({ ch, ...look })));
        return this.count(self);
      },
      deleteText: (from: number, to: number) => {
        this.write();
        this.chars.splice(from, this.slice(from, to).length);
        return this.count(self);
      },
    };
    HANDLES.set(self, this);
    return self;
  }

  private write(): void {
    if (this.world.readOnly) throw new Error("Exception: You do not have permission to edit this document");
  }

  private at(offset: number): Char {
    return this.slice(offset, offset)[0];
  }

  private slice(from: number, to: number): Char[] {
    if (from < 0 || to < from || to >= this.chars.length) {
      throw new Error(`Exception: Index (${to}) must be less than the content length (${this.chars.length})`);
    }
    return this.chars.slice(from, to + 1);
  }
}

const HANDLES = new WeakMap<object, TextRun>();

export type Run = string | ({ text: string; alignment?: "SUBSCRIPT" | "SUPERSCRIPT" } & Attributes);
type Inline = Run | Node;

function inline(parts: Inline[]): Node[] {
  const out: Node[] = [];
  let runs: Run[] = [];
  const flush = () => {
    if (runs.length > 0) out.push(new TextRun(runs));
    runs = [];
  };
  for (const part of parts) {
    if (part instanceof Node) {
      flush();
      out.push(part);
    } else runs.push(part);
  }
  flush();
  return out;
}

export const p = (...parts: Inline[]) => new Node("PARAGRAPH", inline(parts));
export const li = (...parts: Inline[]) => new Node("LIST_ITEM", inline(parts));
export const image = () => new Node("INLINE_IMAGE");
export const equation = (text: string) => new Node("EQUATION", [new TextRun([text])]);
export const contents = (...lines: string[]) => new Node("TABLE_OF_CONTENTS", lines.map((line) => p(line)));
export const table = (...rows: (string | Node)[][]) =>
  new Node(
    "TABLE",
    rows.map((row) => new Node("TABLE_ROW", row.map((cell) => new Node("TABLE_CELL", [cell instanceof Node ? cell : p(cell)])))),
  );

export class Footnote extends Node {
  readonly section: Node | null;
  constructor(section: Node | null) {
    super("FOOTNOTE");
    this.section = section;
  }
  override attach(world: World, parent: Node | null): this {
    this.section?.attach(world, null);
    return super.attach(world, parent);
  }
}
export const footnote = (...parts: Inline[]) => new Footnote(new Node("FOOTNOTE_SECTION", [p(...parts)]));
export const suggestedFootnote = () => new Footnote(null);

export interface TabSpec {
  title?: string;
  body: Node[];
  header?: Node[];
  footer?: Node[];
  children?: TabSpec[];
}

export interface FakeTab {
  id: string;
  title: string;
  body: Node;
  header: Node | null;
  footer: Node | null;
  children: FakeTab[];
}

export class FakeDocument {
  readonly world: World = { inserted: "previous", readOnly: false, calls: 0, selection: null };
  readonly tabs: FakeTab[];
  private nextId = 0;

  constructor(...tabs: TabSpec[]) {
    this.tabs = tabs.map((tab) => this.build(tab));
  }

  private build(spec: TabSpec): FakeTab {
    const section = (type: TypeName, children?: Node[]) => (children ? new Node(type, children).attach(this.world, null) : null);
    return {
      id: `t.${this.nextId++}`,
      title: spec.title ?? "Tab 1",
      body: section("BODY_SECTION", spec.body)!,
      header: section("HEADER_SECTION", spec.header),
      footer: section("FOOTER_SECTION", spec.footer),
      children: (spec.children ?? []).map((child) => this.build(child)),
    };
  }

  /** Edits the body the way a person or a collaborator would, between two script calls. */
  edit(change: (body: Node[]) => void, tab = 0): void {
    const { body } = this.tabs[tab];
    change(body.children);
    body.attach(this.world, null);
  }

  get text(): string {
    return this.tabs[0].body.text;
  }

  private all(tabs = this.tabs): FakeTab[] {
    return tabs.flatMap((tab) => [tab, ...this.all(tab.children)]);
  }

  service(ui: object): object {
    const { world } = this;
    const count = <T>(value: T): T => {
      world.calls++;
      return value;
    };
    const documentTab = (tab: FakeTab) => ({
      getBody: () => count(tab.body.asSelf()),
      getHeader: () => count(tab.header?.asSelf() ?? null),
      getFooter: () => count(tab.footer?.asSelf() ?? null),
      getFootnotes: () => count(notesIn(tab.body).map((note) => ({ getFootnoteContents: () => count(note.section?.asSelf() ?? null) }))),
      newRange: () => {
        const parts: { node: TextRun; start: number; end: number }[] = [];
        const builder = {
          addElement: (handle: object, start: number, end: number) => {
            const node = HANDLES.get(handle);
            if (!node || start < 0 || end < start || end >= node.chars.length) throw new Error("Exception: invalid range");
            parts.push({ node, start, end });
            return count(builder);
          },
          build: () => count({ tab: tab.id, parts }),
        };
        return count(builder);
      },
    });
    const wrap = (tab: FakeTab): object => ({
      getId: () => count(tab.id),
      getTitle: () => count(tab.title),
      getType: () => count(TabType.DOCUMENT_TAB),
      getChildTabs: () => count(tab.children.map(wrap)),
      asDocumentTab: () => count(documentTab(tab)),
    });
    const document = {
      getTabs: () => count(this.tabs.map(wrap)),
      getTab: (id: string) => {
        const tab = this.all().find((item) => item.id === id);
        return count(tab ? wrap(tab) : null);
      },
      setSelection: (range: { tab: string; parts: { node: TextRun; start: number; end: number }[] }) => {
        const [{ node, start, end }] = range.parts;
        world.selection = { tab: range.tab, text: node.text.slice(start, end + 1), start, end };
        return count(document);
      },
    };
    return { ElementType, TextAlignment, getActiveDocument: () => count(document), getUi: () => ui };
  }
}

function notesIn(node: Node): Footnote[] {
  return node.children.flatMap((child) => (child instanceof Footnote ? [child] : notesIn(child)));
}
