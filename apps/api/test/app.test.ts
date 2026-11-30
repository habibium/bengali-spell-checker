import assert from "node:assert/strict";
import { test } from "node:test";
import { createSpellChecker, type SpellChecker } from "bengali-spell-checker";
import { createApp } from "../src/app.ts";

const checker = await createSpellChecker({
  aff: "SET UTF-8\nFLAG UTF-8\nSFX ক Y 1\nSFX ক 0 য় .\nREP 1\nREP স শ\n",
  dic: "2\nঢাকা/ক\nবাংলাদেশ\n",
});

const app = createApp(checker);

const text = "ঢাকা বাংলাদেস।";
const word = "বাংলাদেস";
const start = text.indexOf(word);
const end = start + word.length;

function check(body: string) {
  return app.request("/api/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

test("health is ready when the checker is already loaded", async () => {
  const res = await app.request("/api/health");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ready: true });
});

test("check returns misspellings with original offsets and suggestions", async () => {
  const res = await check(JSON.stringify({ text }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    misspellings: [{ word, start, end, suggestions: ["বাংলাদেশ"] }],
  });
});

test("check omits suggestions when suggestions is false", async () => {
  const res = await check(JSON.stringify({ text, suggestions: false }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    misspellings: [{ word, start, end }],
  });
});

test("suggest returns corrections for a misspelled word", async () => {
  for (const limit of [undefined, "1", "20"]) {
    const params = new URLSearchParams({ word });
    if (limit !== undefined) params.set("limit", limit);
    const res = await app.request(`/api/suggest?${params}`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      word,
      correct: false,
      suggestions: ["বাংলাদেশ"],
    });
  }
});

test("suggest returns no suggestions for a correct word", async () => {
  const correct = "বাংলাদেশ";
  const res = await app.request(`/api/suggest?${new URLSearchParams({ word: correct })}`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { word: correct, correct: true, suggestions: [] });
});

test("check rejects invalid JSON", async () => {
  const res = await check("{");
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "Invalid JSON" });
});

test("check rejects a missing text field", async () => {
  const res = await check(JSON.stringify({}));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "text must be a string" });
});

test("check rejects a non-string text field", async () => {
  for (const text of [1, null]) {
    const res = await check(JSON.stringify({ text }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "text must be a string" });
  }
});

test("check rejects a non-boolean suggestions field", async () => {
  const res = await check(JSON.stringify({ text: word, suggestions: "false" }));
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: "suggestions must be a boolean" });
});

test("suggest rejects a missing word", async () => {
  for (const path of ["/api/suggest", "/api/suggest?word="]) {
    const res = await app.request(path);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "word is required" });
  }
});

test("check rejects an out-of-range limit", async () => {
  for (const limit of [0, 21, 1.5, "5"]) {
    const res = await check(JSON.stringify({ text: word, limit }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "limit must be an integer from 1 to 20" });
  }
});

test("suggest rejects an out-of-range limit", async () => {
  for (const limit of ["0", "21", "1.5"]) {
    const res = await app.request(`/api/suggest?${new URLSearchParams({ word, limit })}`);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: "limit must be an integer from 1 to 20" });
  }
});

test("check rejects text longer than 100000 characters", async () => {
  const res = await check(JSON.stringify({ text: "a".repeat(100_001) }));
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: "text must be at most 100000 characters" });
});

test("check accepts text of 100000 characters", async () => {
  const res = await check(JSON.stringify({ text: "a".repeat(100_000) }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { misspellings: [] });
});

test("check accepts the limit boundaries", async () => {
  for (const limit of [1, 20]) {
    const res = await check(JSON.stringify({ text: word, limit }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      misspellings: [{ word, start: 0, end: word.length, suggestions: ["বাংলাদেশ"] }],
    });
  }
});

test("cors allows hoppscotch and the local web app", async () => {
  for (const origin of ["https://hoppscotch.io", "http://localhost:3000"]) {
    const res = await app.request("/api/health", { headers: { origin } });
    assert.equal(res.headers.get("access-control-allow-origin"), origin);
  }
});

test("check waits until a loading checker resolves", async () => {
  let release: (value: SpellChecker) => void = () => {};
  const gate = new Promise<SpellChecker>((resolve) => {
    release = resolve;
  });
  const pendingApp = createApp(gate);

  const health = await pendingApp.request("/api/health");
  assert.deepEqual(await health.json(), { ready: false });

  let finished = false;
  const pending = (async () => {
    const res = await pendingApp.request("/api/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: word }),
    });
    finished = true;
    return res;
  })();

  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(finished, false);

  release(checker);
  const res = await pending;
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    misspellings: [{ word, start: 0, end: word.length, suggestions: ["বাংলাদেশ"] }],
  });

  const ready = await pendingApp.request("/api/health");
  assert.deepEqual(await ready.json(), { ready: true });
});
