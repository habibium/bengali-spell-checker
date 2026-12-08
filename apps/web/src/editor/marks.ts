import { StateEffect, StateField, type ChangeSet, type Text } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import type { Range } from "../spell/coverage.ts";
import type { Flag, FlagKind } from "../spell/protocol.ts";

interface MarkSpec {
  word: string;
  kind: FlagKind;
}

/** How one transaction touched the text. `dirty` is the whole lines around a single edit, in the new document. */
export type Edit =
  | { type: "none" }
  | { type: "reset" }
  | { type: "single"; from: number; to: number; inserted: number; dirty: Range };

export function describeEdit(changes: ChangeSet, doc: Text): Edit {
  let count = 0;
  let fromA = 0;
  let toA = 0;
  let fromB = 0;
  let toB = 0;
  changes.iterChanges((a, b, c, d) => {
    count += 1;
    fromA = a;
    toA = b;
    fromB = c;
    toB = d;
  });
  if (count === 0) return { type: "none" };
  if (count > 1 || (fromA === 0 && toA === changes.length)) return { type: "reset" };
  return {
    type: "single",
    from: fromA,
    to: toA,
    inserted: toB - fromB,
    dirty: { from: doc.lineAt(fromB).from, to: doc.lineAt(toB).to },
  };
}

/** Replace the marks inside `range` with `flags`. */
export const setMarks = StateEffect.define<{ range: Range; flags: Flag[] }>();
export const clearMarks = StateEffect.define<null>();
/** Drop every mark whose word `matches`. */
export const dropMarks = StateEffect.define<(word: string) => boolean>();

const outside = (range: Range) => (from: number, to: number) => to <= range.from || from >= range.to;

function decoration(flag: Flag): Decoration {
  const spec: MarkSpec = { word: flag.word, kind: flag.kind };
  return Decoration.mark({
    class:
      flag.kind === "variant"
        ? "cm-lintRange cm-lintRange-warning cm-spelling-variant"
        : "cm-lintRange cm-lintRange-error",
    ...spec,
  });
}

export const spellMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    let next = marks;
    if (tr.docChanged) {
      const edit = describeEdit(tr.changes, tr.state.doc);
      if (edit.type === "reset") next = Decoration.none;
      else {
        next = next.map(tr.changes);
        if (edit.type === "single") {
          next = next.update({ filter: outside(edit.dirty), filterFrom: edit.dirty.from, filterTo: edit.dirty.to });
        }
      }
    }
    for (const effect of tr.effects) {
      if (effect.is(clearMarks)) next = Decoration.none;
      else if (effect.is(setMarks)) {
        const { range, flags } = effect.value;
        const length = tr.state.doc.length;
        next = next.update({
          filter: outside(range),
          filterFrom: range.from,
          filterTo: range.to,
          add: flags
            .filter((flag) => flag.from >= 0 && flag.to <= length && flag.from < flag.to)
            .map((flag) => decoration(flag).range(flag.from, flag.to)),
          sort: true,
        });
      } else if (effect.is(dropMarks)) {
        const matches = effect.value;
        next = next.update({ filter: (_from, _to, value) => !matches((value.spec as MarkSpec).word) });
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

function toFlag(from: number, to: number, value: Decoration): Flag {
  const spec = value.spec as MarkSpec;
  return { from, to, word: spec.word, kind: spec.kind };
}

export function markCount(marks: DecorationSet): number {
  return marks.size;
}

/** The mark under `pos`, preferring one the position is inside over one it only touches. */
export function markAt(marks: DecorationSet, pos: number): Flag | null {
  let inside: Flag | null = null;
  let start: Flag | null = null;
  let end: Flag | null = null;
  marks.between(pos, pos, (from, to, value) => {
    if (pos > from && pos < to) {
      inside = toFlag(from, to, value);
      return false;
    }
    if (pos === from) start ??= toFlag(from, to, value);
    else if (pos === to) end ??= toFlag(from, to, value);
    return undefined;
  });
  return inside ?? start ?? end;
}

/** The first mark starting at or after `pos`, wrapping to the first mark. */
export function markAfter(marks: DecorationSet, pos: number): Flag | null {
  let found: Flag | null = null;
  const cursor = marks.iter(pos);
  while (cursor.value) {
    if (cursor.from >= pos) {
      found = toFlag(cursor.from, cursor.to, cursor.value);
      break;
    }
    cursor.next();
  }
  if (found) return found;
  const first = marks.iter();
  return first.value ? toFlag(first.from, first.to, first.value) : null;
}

/** The last mark ending at or before `pos`, wrapping to the last mark. */
export function markBefore(marks: DecorationSet, pos: number): Flag | null {
  let found: Flag | null = null;
  let last: Flag | null = null;
  for (const cursor = marks.iter(); cursor.value; cursor.next()) {
    last = toFlag(cursor.from, cursor.to, cursor.value);
    if (cursor.to <= pos) found = last;
  }
  return found ?? last;
}
