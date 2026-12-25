import type { Outcome, Replaced, Section, SectionKind, TabInfo, Target, TextNode } from "../shared/protocol.ts";
import { contextAt, contextOffset, fingerprint, hasBengali, occurrences, sectionKey, splice } from "../shared/text.ts";

type Doc = GoogleAppsScript.Document.Document;
type DocumentTab = GoogleAppsScript.Document.DocumentTab;
type Element = GoogleAppsScript.Document.Element;
type Text = GoogleAppsScript.Document.Text;

/** The part of ContainerElement every container shares. */
interface Container {
  getNumChildren(): number;
  getChild(index: number): Element;
  getText(): string;
}

interface Place {
  node: Text;
  path: number[];
  start: number;
}

const KINDS: SectionKind[] = ["body", "header", "footer", "footnotes"];

export function listTabs(doc: Doc): TabInfo[] {
  const out: TabInfo[] = [];
  const visit = (tabs: GoogleAppsScript.Document.Tab[]): void => {
    for (const tab of tabs) {
      // The DocumentApp reference does not list the TabType enum, so compare by name.
      if (String(tab.getType()) === "DOCUMENT_TAB") out.push({ id: tab.getId(), title: tab.getTitle() });
      visit(tab.getChildTabs());
    }
  };
  visit(doc.getTabs());
  return out;
}

export function readSections(doc: Doc, tab: string): Section[] {
  const content = openTab(doc, tab);
  if (!content) return [];
  return KINDS.flatMap((kind) => {
    const roots = sectionRoots(content, kind);
    if (roots.length === 0) return [];
    const nodes: TextNode[] = [];
    eachText(roots, kind, (node, path) => {
      const text = node.getText();
      if (hasBengali(text)) nodes.push({ path, text });
    });
    return [{ tab, kind, print: printOf(roots), nodes }];
  });
}

export function selectTarget(doc: Doc, target: Target): Outcome {
  const content = openTab(doc, target.tab);
  if (!content) return "stale";
  const roots = sectionRoots(content, target.kind);
  const [place] = locate(roots, target.kind, [target], printOf(roots) === target.print);
  if (!place) return "stale";
  const range = content.newRange().addElement(place.node, place.start, place.start + target.word.length - 1);
  doc.setSelection(range.build());
  return "done";
}

export function replaceTargets(doc: Doc, targets: Target[], replacement: string): Replaced {
  const outcomes: Outcome[] = targets.map(() => "stale");
  const prints: Record<string, string> = {};
  let changed = false;
  const bySection = new Map<string, number[]>();
  targets.forEach((target, index) => {
    const key = sectionKey(target.tab, target.kind);
    bySection.set(key, [...(bySection.get(key) ?? []), index]);
  });

  for (const [key, indexes] of bySection) {
    const wanted = indexes.map((index) => targets[index]);
    const content = openTab(doc, wanted[0].tab);
    const roots = content ? sectionRoots(content, wanted[0].kind) : [];
    const print = printOf(roots);
    const same = wanted.every((target) => target.print === print);
    if (!same) changed = true;

    const places = locate(roots, wanted[0].kind, wanted, same);
    const edits = places.flatMap((place, i) => (place ? [{ place, index: indexes[i], word: wanted[i].word }] : []));
    if (edits.length < wanted.length) changed = true;
    // Later words first, so an edit never moves one that is still to come.
    edits.sort((a, b) => b.place.start - a.place.start);
    const seen = new Set<string>();
    for (const { place, index, word } of edits) {
      const spot = `${place.path.join(".")}@${place.start}`;
      if (seen.has(spot)) continue;
      seen.add(spot);
      replaceWord(place.node, place.start, word, replacement);
      outcomes[index] = "done";
    }
    prints[key] = printOf(roots);
  }
  return { outcomes, changed, prints: changed ? {} : prints };
}

/**
 * Resolves each target, or null when the word cannot be proven to be the one that was scanned.
 * An unchanged section is trusted by path. After an edit, only a context that was unique at the
 * scan and is still unique now identifies a word.
 */
function locate(roots: Container[], kind: SectionKind, targets: Target[], same: boolean): (Place | null)[] {
  if (same) {
    return targets.map((target) => {
      const node = resolve(roots, kind, target.path);
      if (!node || contextAt(node.getText(), target.start, target.word.length) !== target.context) return null;
      return { node, path: target.path, start: target.start };
    });
  }
  if (!targets.some((target) => target.unique)) return targets.map(() => null);
  const nodes: { node: Text; path: number[]; text: string }[] = [];
  eachText(roots, kind, (node, path) => nodes.push({ node, path, text: node.getText() }));
  return targets.map((target) => {
    if (!target.unique) return null;
    const found = nodes.flatMap(({ node, path, text }) =>
      occurrences(text, target.context).map((at) => ({ node, path, start: at + contextOffset(target.start) - 1 })),
    );
    return found.length === 1 ? found[0] : null;
  });
}

function replaceWord(node: Text, start: number, from: string, to: string): void {
  const edit = splice(from, to);
  const at = start + edit.at;
  if (edit.insert) {
    // The letter whose formatting the new text takes: the first one replaced, else the one before.
    const model = edit.remove > 0 || edit.at === 0 ? at : at - 1;
    const attributes = node.getAttributes(model);
    const alignment = node.getTextAlignment(model);
    const into = edit.remove > 0 ? at + 1 : at;
    node.insertText(into, edit.insert);
    const end = into + edit.insert.length - 1;
    // Docs does not say which formatting inserted text gets, so check it instead of assuming.
    if (JSON.stringify(node.getAttributes(into)) !== JSON.stringify(attributes)) node.setAttributes(into, end, attributes);
    if (node.getTextAlignment(into) !== alignment) {
      node.setTextAlignment(into, end, alignment ?? DocumentApp.TextAlignment.NORMAL);
    }
    if (edit.remove > 1) node.deleteText(end + 1, end + edit.remove - 1);
    if (edit.remove > 0) node.deleteText(at, at);
  } else if (edit.remove > 0) {
    node.deleteText(at, at + edit.remove - 1);
  }
}

function openTab(doc: Doc, id: string): DocumentTab | null {
  const tab = doc.getTab(id);
  return tab ? tab.asDocumentTab() : null;
}

function sectionRoots(content: DocumentTab, kind: SectionKind): Container[] {
  switch (kind) {
    case "body":
      return [content.getBody()];
    case "header":
      return [content.getHeader()].filter((section) => section !== null);
    case "footer":
      return [content.getFooter()].filter((section) => section !== null);
    case "footnotes":
      return (content.getFootnotes() ?? []).flatMap((note) => {
        // A footnote that exists only as a suggestion has no contents yet.
        const section = note.getFootnoteContents();
        return section ? [section] : [];
      });
  }
}

const printOf = (roots: Container[]): string => fingerprint(roots.map((root) => root.getText()).join("\u0001"));

function eachText(roots: Container[], kind: SectionKind, visit: (node: Text, path: number[]) => void): void {
  // Every DocumentApp call is a slow round trip, so one getText rules out a whole branch.
  const walk = (container: Container, path: number[]): void => {
    if (!hasBengali(container.getText())) return;
    const count = container.getNumChildren();
    for (let index = 0; index < count; index++) {
      const child = container.getChild(index);
      const type = child.getType();
      const here = [...path, index];
      if (type === DocumentApp.ElementType.TEXT) visit(child.asText(), here);
      else {
        const inner = asContainer(child, type);
        if (inner) walk(inner, here);
      }
    }
  };
  roots.forEach((root, index) => walk(root, kind === "footnotes" ? [index] : []));
}

function resolve(roots: Container[], kind: SectionKind, path: number[]): Text | null {
  const [first, ...rest] = path;
  let container: Container | undefined | null = kind === "footnotes" ? roots[first] : roots[0];
  const steps = kind === "footnotes" ? rest : path;
  for (let i = 0; i < steps.length; i++) {
    if (!container || steps[i] >= container.getNumChildren()) return null;
    const child = container.getChild(steps[i]);
    const type = child.getType();
    if (i === steps.length - 1) return type === DocumentApp.ElementType.TEXT ? child.asText() : null;
    container = asContainer(child, type);
  }
  return null;
}

/** Containers worth reading. A table of contents repeats the headings, and equations are not prose. */
function asContainer(element: Element, type: GoogleAppsScript.Document.ElementType): Container | null {
  const types = DocumentApp.ElementType;
  switch (type) {
    case types.PARAGRAPH:
      return element.asParagraph();
    case types.LIST_ITEM:
      return element.asListItem();
    case types.TABLE:
      return element.asTable();
    case types.TABLE_ROW:
      return element.asTableRow();
    case types.TABLE_CELL:
      return element.asTableCell();
    default:
      return null;
  }
}
