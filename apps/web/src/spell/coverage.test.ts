import assert from "node:assert/strict";
import { test } from "node:test";
import { coverAfterEdit, pickChunk, snapDoc, snapRange } from "./coverage.ts";

test("snapRange finishes a conjunct instead of cutting it", () => {
  const text = "ক্ষ্ম হ্যাঁ";
  assert.equal(text.indexOf(" "), 5);
  assert.deepEqual(snapRange(text, { from: 0, to: 2 }), { from: 0, to: 5 });
  assert.deepEqual(snapRange(text, { from: 0, to: 5 }), { from: 0, to: 5 });
});

test("snapDoc snaps like snapRange while reading only a window", () => {
  const text = `${"ক".repeat(2000)} ক্ষ্ম হ্যাঁ ${"খ".repeat(2000)}`;
  let read = 0;
  const doc = {
    length: text.length,
    sliceString(from: number, to: number) {
      read += to - from;
      return text.slice(from, to);
    },
  };
  const at = text.indexOf("ক্ষ্ম");
  assert.deepEqual(snapDoc(doc, { from: at + 1, to: at + 2 }), snapRange(text, { from: at + 1, to: at + 2 }));
  assert.ok(read < 1200);
});

test("coverAfterEdit shifts later coverage and uncovers the edited lines", () => {
  const covered = [
    { from: 0, to: 10 },
    { from: 20, to: 30 },
  ];
  assert.deepEqual(coverAfterEdit(covered, 12, 12, 3, { from: 11, to: 18 }), [
    { from: 0, to: 10 },
    { from: 23, to: 33 },
  ]);
  assert.deepEqual(coverAfterEdit([{ from: 0, to: 30 }], 5, 7, 0, { from: 0, to: 9 }), [{ from: 9, to: 28 }]);
});

test("pickChunk prefers text inside the viewport", () => {
  assert.deepEqual(pickChunk(100, [{ from: 0, to: 10 }], { from: 80, to: 100 }, 30), { from: 80, to: 100 });
  assert.deepEqual(pickChunk(100, [], { from: 50, to: 60 }, 10), { from: 50, to: 60 });
  assert.equal(pickChunk(100, [{ from: 0, to: 100 }], { from: 0, to: 10 }, 10), null);
  assert.deepEqual(pickChunk(100, [{ from: 50, to: 100 }], { from: 60, to: 80 }, 10), { from: 0, to: 10 });
});
