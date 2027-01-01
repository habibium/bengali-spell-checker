import type { Section, SectionKind, Target } from "../shared/protocol.ts";
import { contextAt, normalize, occurrences, sectionKey } from "../shared/text.ts";
import type { Flag, FlagKind } from "../worker/messages.ts";

export interface Issue {
  section: Section;
  node: number;
  start: number;
  word: string;
}

/** Every place in the document with the same misspelling. */
export interface Group {
  key: string;
  word: string;
  kind: FlagKind;
  issues: Issue[];
}

export const textsOf = (sections: Section[]): string[] =>
  sections.flatMap((section) => section.nodes.map((node) => node.text));

/** Groups flags by word, in document order. `flags` lines up with `textsOf(sections)`. */
export function groupIssues(sections: Section[], flags: Flag[][], skip: ReadonlySet<string>): Group[] {
  const groups = new Map<string, Group>();
  let index = 0;
  for (const section of sections) {
    for (let node = 0; node < section.nodes.length; node++) {
      for (const flag of flags[index++] ?? []) {
        const key = normalize(flag.word);
        if (skip.has(key)) continue;
        const group = groups.get(key) ?? { key, word: flag.word, kind: flag.kind, issues: [] };
        group.issues.push({ section, node, start: flag.start, word: flag.word });
        groups.set(key, group);
      }
    }
  }
  return [...groups.values()];
}

export function targetOf(issue: Issue): Target {
  const { section, node, start, word } = issue;
  const { path, text } = section.nodes[node];
  const context = contextAt(text, start, word.length);
  let count = 0;
  for (const other of section.nodes) count += occurrences(other.text, context).length;
  return { tab: section.tab, kind: section.kind, print: section.print, path, start, word, context, unique: count === 1 };
}

/** Applies confirmed replacements to the scanned text, so nothing has to be read again. */
export function applyReplacement(sections: Section[], replaced: Issue[], replacement: string, prints: Record<string, string>): void {
  const lastFirst = [...replaced].sort((a, b) => b.start - a.start);
  for (const { section, node, start, word } of lastFirst) {
    const target = section.nodes[node];
    target.text = target.text.slice(0, start) + replacement + target.text.slice(start + word.length);
  }
  for (const section of sections) {
    section.print = prints[sectionKey(section.tab, section.kind)] ?? section.print;
  }
}

export interface Snippet {
  before: string;
  word: string;
  after: string;
}

export function snippetOf(issue: Issue, reach = 32): Snippet {
  const { text } = issue.section.nodes[issue.node];
  const end = issue.start + issue.word.length;
  let from = Math.max(0, issue.start - reach);
  let to = Math.min(text.length, end + reach);
  // Cut at a space, so a conjunct is never shown in half.
  if (from > 0) from = Math.min(issue.start, text.indexOf(" ", from) + 1 || issue.start);
  if (to < text.length) to = Math.max(end, text.lastIndexOf(" ", to));
  return {
    before: (from > 0 ? "…" : "") + text.slice(from, issue.start),
    word: issue.word,
    after: text.slice(end, to) + (to < text.length ? "…" : ""),
  };
}

export const outsideBody = (issue: Issue): Exclude<SectionKind, "body"> | null =>
  issue.section.kind === "body" ? null : issue.section.kind;
