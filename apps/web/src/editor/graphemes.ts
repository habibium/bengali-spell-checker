import { EditorSelection, type EditorState, type SelectionRange, type TransactionSpec } from "@codemirror/state";
import type { Command } from "@codemirror/view";

// CodeMirror's cluster breaker steps inside Bengali conjuncts. Arrow keys follow grapheme clusters instead.
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function clusterEnd(text: string, pos: number, forward: boolean): number {
  if (forward) {
    for (const part of segmenter.segment(text)) {
      const end = part.index + part.segment.length;
      if (end > pos) return end;
    }
    return text.length;
  }
  let previous = 0;
  for (const part of segmenter.segment(text)) {
    if (part.index >= pos) return previous;
    previous = part.index;
  }
  return previous;
}

function movePoint(state: EditorState, pos: number, forward: boolean): number {
  const line = state.doc.lineAt(pos);
  if (forward) {
    if (pos < line.to) return line.from + clusterEnd(line.text, pos - line.from, true);
    return Math.min(state.doc.length, pos + 1);
  }
  if (pos > line.from) return line.from + clusterEnd(line.text, pos - line.from, false);
  return Math.max(0, pos - 1);
}

function selection(state: EditorState, map: (range: SelectionRange) => SelectionRange): TransactionSpec {
  return {
    selection: EditorSelection.create(state.selection.ranges.map(map), state.selection.mainIndex),
    scrollIntoView: true,
    userEvent: "select",
  };
}

export function moveByCluster(forward: boolean): Command {
  return (view) => {
    view.dispatch(
      selection(view.state, (range) => {
        const pos = range.empty ? movePoint(view.state, range.head, forward) : forward ? range.to : range.from;
        return EditorSelection.cursor(pos);
      }),
    );
    return true;
  };
}

export function selectByCluster(forward: boolean): Command {
  return (view) => {
    view.dispatch(
      selection(view.state, (range) => EditorSelection.range(range.anchor, movePoint(view.state, range.head, forward))),
    );
    return true;
  };
}

export function moveToLineEdge(forward: boolean): Command {
  return (view) => {
    view.dispatch(
      selection(view.state, (range) => {
        const line = view.state.doc.lineAt(range.head);
        return EditorSelection.cursor(forward ? line.to : line.from);
      }),
    );
    return true;
  };
}

export function selectToLineEdge(forward: boolean): Command {
  return (view) => {
    view.dispatch(
      selection(view.state, (range) => {
        const line = view.state.doc.lineAt(range.head);
        return EditorSelection.range(range.anchor, forward ? line.to : line.from);
      }),
    );
    return true;
  };
}

export function deleteByCluster(forward: boolean): Command {
  return (view) => {
    if (view.state.readOnly) return false;
    const change = view.state.changeByRange((range) => {
      if (!range.empty) {
        return { changes: { from: range.from, to: range.to }, range: EditorSelection.cursor(range.from) };
      }
      const next = movePoint(view.state, range.head, forward);
      const from = Math.min(range.head, next);
      const to = Math.max(range.head, next);
      if (from === to) return { range };
      return { changes: { from, to }, range: EditorSelection.cursor(from) };
    });
    view.dispatch(view.state.update(change, { userEvent: "delete", scrollIntoView: true }));
    return true;
  };
}
