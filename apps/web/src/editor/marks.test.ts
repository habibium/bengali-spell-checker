import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState } from "@codemirror/state";
import { markAfter, markAt, markBefore, markCount, setMarks, spellMarks } from "./marks.ts";
import type { Flag } from "../spell/protocol.ts";

const error = (from: number, to: number, word: string): Flag => ({ from, to, word, kind: "error" });

function withMarks(doc: string, flags: Flag[]) {
  const state = EditorState.create({ doc, extensions: [spellMarks] });
  return state.update({ effects: setMarks.of({ range: { from: 0, to: doc.length }, flags }) }).state;
}

test("markAt treats the cursor just after a word as that word", () => {
  const marks = withMarks("ক্ষ্ম আর", [error(0, 5, "ক্ষ্ম")]).field(spellMarks);
  assert.equal(markAt(marks, 0)?.word, "ক্ষ্ম");
  assert.equal(markAt(marks, 3)?.word, "ক্ষ্ম");
  assert.equal(markAt(marks, 5)?.word, "ক্ষ্ম");
  assert.equal(markAt(marks, 6), null);
});

test("an edit drops marks on its line and maps the others", () => {
  const state = withMarks("ক্ষ্ম\nab cd", [error(0, 5, "ক্ষ্ম"), error(6, 8, "ab"), error(9, 11, "cd")]);
  const next = state.update({ changes: { from: 8, insert: "x" } }).state;
  const marks = next.field(spellMarks);
  assert.equal(markCount(marks), 1);
  assert.equal(markAt(marks, 2)?.word, "ক্ষ্ম");

  const above = state.update({ changes: { from: 0, insert: "নতুন\n" } }).state.field(spellMarks);
  assert.equal(markCount(above), 2);
  assert.deepEqual(markAt(above, 12), { from: 11, to: 13, word: "ab", kind: "error" });
});

test("setMarks replaces only the marks inside its range", () => {
  const state = withMarks("ab cd ef", [error(0, 2, "ab"), error(6, 8, "ef")]);
  const next = state.update({ effects: setMarks.of({ range: { from: 3, to: 8 }, flags: [error(3, 5, "cd")] }) }).state;
  const marks = next.field(spellMarks);
  assert.equal(markCount(marks), 2);
  assert.equal(markAt(marks, 4)?.word, "cd");
  assert.equal(markAt(marks, 7), null);
});

test("markAfter and markBefore wrap around", () => {
  const marks = withMarks("ab cd ef", [error(0, 2, "ab"), error(6, 8, "ef")]).field(spellMarks);
  assert.equal(markAfter(marks, 3)?.word, "ef");
  assert.equal(markAfter(marks, 8)?.word, "ab");
  assert.equal(markBefore(marks, 5)?.word, "ab");
  assert.equal(markBefore(marks, 0)?.word, "ef");
});
