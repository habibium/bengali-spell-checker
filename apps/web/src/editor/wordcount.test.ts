import assert from "node:assert/strict";
import { test } from "node:test";
import { ChangeSet, Text } from "@codemirror/state";
import { localDelta, WordCounter } from "./wordcount.ts";

Object.assign(globalThis, { window: globalThis });

const count = (text: string) => (text.match(/[ঀ-৿]+/g) ?? []).length;
const doc = (text: string) => Text.of(text.split("\n"));

function apply(before: Text, spec: { from: number; to?: number; insert?: string }[]) {
  const changes = ChangeSet.of(spec, before.length);
  return { changes, after: changes.apply(before) };
}

test("localDelta matches a full recount for edits inside, between and across words", () => {
  const before = doc("আমি বাংলায় লিখি।\nতুমি পড়ো");
  const edits = [
    [{ from: 1, insert: "ক" }],
    [{ from: 3, to: 4 }],
    [{ from: 3, insert: " " }],
    [{ from: 1, insert: " খ " }],
    [{ from: 0, to: before.length, insert: "এক দুই তিন" }],
    [{ from: 4, to: 20, insert: "\nনতুন লাইন\n" }],
    [
      { from: 0, insert: "ক " },
      { from: before.length, insert: " শেষ" },
    ],
  ];
  for (const spec of edits) {
    const { changes, after } = apply(before, spec);
    const delta = localDelta(before, after, changes, count);
    assert.equal(delta, count(after.toString()) - count(before.toString()), JSON.stringify(spec));
  }
});

test("localDelta gives up on a span without whitespace nearby", () => {
  const before = doc("ক".repeat(5000));
  const { changes, after } = apply(before, [{ from: 2500, insert: "খ" }]);
  assert.equal(localDelta(before, after, changes, count), null);
});

test("WordCounter counts a large document in steps and catches up on edits made meanwhile", async () => {
  const counts: number[] = [];
  const start = doc("শব্দ ".repeat(40_000));
  const counter = new WordCounter(start, { count, onCount: (words) => counts.push(words), delay: 0 });
  const { changes, after } = apply(start, [{ from: 0, insert: "নতুন " }]);
  counter.update(changes, after);
  await new Promise((resolve) => setTimeout(resolve, 200));
  counter.destroy();
  assert.equal(counts.at(-1), 40_001);
});
