import assert from "node:assert/strict";
import { test } from "node:test";
import { afterEdit, expandToLines, markAt, pickChunk, snapRange } from "./coverage.ts";
import type { Flag } from "./protocol.ts";

const error = (from: number, to: number, word: string): Flag => ({ from, to, word, kind: "error" });

test("snapRange finishes a conjunct instead of cutting it", () => {
  const text = "ক্ষ্ম হ্যাঁ";
  assert.equal(text.indexOf(" "), 5);
  assert.deepEqual(snapRange(text, { from: 0, to: 2 }), { from: 0, to: 5 });
  assert.deepEqual(snapRange(text, { from: 0, to: 5 }), { from: 0, to: 5 });
});

test("expandToLines covers every line an edit touches", () => {
  const text = "ক্ষ্ম\nabc";
  assert.deepEqual(expandToLines(text, 7, 8), { from: 6, to: 9 });
  assert.deepEqual(expandToLines(text, 0, text.length), { from: 0, to: text.length });
});

test("afterEdit drops flags on the edited line and keeps the other line", () => {
  const oldText = "ক্ষ্ম\nab";
  const flags = [error(0, 5, "ক্ষ্ম"), error(6, 8, "ab")];
  const next = afterEdit(flags, [{ from: 0, to: oldText.length }], 8, 8, "c", "ক্ষ্ম\nabc");
  assert.deepEqual(next.flags, [error(0, 5, "ক্ষ্ম")]);
  assert.deepEqual(next.covered, [{ from: 0, to: 6 }]);
});

test("afterEdit clears coverage when the whole document is replaced", () => {
  const next = afterEdit([error(0, 2, "ab")], [{ from: 0, to: 2 }], 0, 2, "ক্ষ্ম", "ক্ষ্ম");
  assert.deepEqual(next, { flags: [], covered: [] });
});

test("pickChunk prefers text inside the viewport", () => {
  assert.deepEqual(pickChunk(100, [{ from: 0, to: 10 }], { from: 80, to: 100 }, 30), { from: 80, to: 100 });
  assert.deepEqual(pickChunk(100, [], { from: 50, to: 60 }, 10), { from: 50, to: 60 });
  assert.equal(pickChunk(100, [{ from: 0, to: 100 }], { from: 0, to: 10 }, 10), null);
  assert.deepEqual(pickChunk(100, [{ from: 50, to: 100 }], { from: 60, to: 80 }, 10), { from: 0, to: 10 });
});

test("markAt treats the cursor just after a word as that word", () => {
  const flags = [error(0, 5, "ক্ষ্ম")];
  assert.equal(markAt(flags, 0)?.word, "ক্ষ্ম");
  assert.equal(markAt(flags, 3)?.word, "ক্ষ্ম");
  assert.equal(markAt(flags, 5)?.word, "ক্ষ্ম");
  assert.equal(markAt(flags, 6), null);
});
