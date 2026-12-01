import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DEBOUNCE_MS,
  DEFAULT_LANGUAGES,
  DEFAULT_MAX_DOCUMENT_CHARS,
  createDebouncedByKey,
  exceedsSizeLimit,
  isLanguageEnabled,
  positionAtUtf16,
  rangeFromUtf16Offsets,
  skipReason,
  wordListEdits,
  type Timer,
} from "../src/text.ts";

test("maps UTF-16 offsets onto 0-based lines and characters", () => {
  const text = "ab\nবাংলা";
  const start = text.indexOf("বাংলা");
  assert.equal(start, 3);
  assert.deepEqual(rangeFromUtf16Offsets(text, start, start + "বাংলা".length), {
    start: { line: 1, character: 0 },
    end: { line: 1, character: 5 },
  });
});

test("counts a surrogate pair as two UTF-16 code units", () => {
  const text = "😀\nক";
  assert.equal(text.indexOf("ক"), 3);
  assert.deepEqual(rangeFromUtf16Offsets(text, 3, 4), {
    start: { line: 1, character: 0 },
    end: { line: 1, character: 1 },
  });
  assert.deepEqual(positionAtUtf16("a😀b", 3), { line: 0, character: 3 });
});

test("a word ending in য plus nukta keeps U+09BC as its last UTF-16 unit", () => {
  const word = "বাংলায়";
  assert.equal(word.normalize("NFC"), word);
  assert.equal(word.charCodeAt(word.length - 1), 0x09bc);
  const text = `শুরু ${word}\nপর`;
  const start = text.indexOf(word);
  const range = rangeFromUtf16Offsets(text, start, start + word.length);
  assert.equal(text.slice(start, start + word.length), word);
  assert.deepEqual(range.start, { line: 0, character: start });
  assert.deepEqual(range.end, { line: 0, character: start + word.length });
});

test("CRLF stays on the line it ends, matching VS Code positions", () => {
  const text = "a\r\nb";
  assert.deepEqual(positionAtUtf16(text, 0), { line: 0, character: 0 });
  assert.deepEqual(positionAtUtf16(text, 1), { line: 0, character: 1 });
  assert.deepEqual(positionAtUtf16(text, 2), { line: 0, character: 2 });
  assert.deepEqual(positionAtUtf16(text, 3), { line: 1, character: 0 });
  assert.deepEqual(rangeFromUtf16Offsets(text, 3, 4).end, { line: 1, character: 1 });
});

test("clamps offsets to the text and keeps an empty document at 0:0", () => {
  assert.deepEqual(positionAtUtf16("", 4), { line: 0, character: 0 });
  assert.deepEqual(positionAtUtf16("ab", -3), { line: 0, character: 0 });
  assert.deepEqual(positionAtUtf16("ab", 9), { line: 0, character: 2 });
  assert.deepEqual(positionAtUtf16("a\n", 2), { line: 1, character: 0 });
});

test("default languages are the documented set, and * means every language", () => {
  assert.deepEqual(
    [...DEFAULT_LANGUAGES],
    ["plaintext", "markdown", "latex", "html", "restructuredtext", "git-commit"],
  );
  for (const languageId of DEFAULT_LANGUAGES) {
    assert.equal(isLanguageEnabled(languageId, DEFAULT_LANGUAGES), true);
  }
  assert.equal(isLanguageEnabled("typescript", DEFAULT_LANGUAGES), false);
  assert.equal(isLanguageEnabled("typescript", ["markdown", "*"]), true);
  assert.equal(isLanguageEnabled("markdown", []), false);
});

test("size guard skips only documents over the limit", () => {
  assert.equal(DEFAULT_MAX_DOCUMENT_CHARS, 1_000_000);
  assert.equal(exceedsSizeLimit(1_000_000, DEFAULT_MAX_DOCUMENT_CHARS), false);
  assert.equal(exceedsSizeLimit(1_000_001, DEFAULT_MAX_DOCUMENT_CHARS), true);
});

test("skipReason names disabled, scheme, language, and size", () => {
  const base = {
    enabled: true,
    languageId: "markdown",
    languages: DEFAULT_LANGUAGES,
    length: 20,
    maxChars: DEFAULT_MAX_DOCUMENT_CHARS,
    scheme: "file",
  };
  assert.equal(skipReason(base), undefined);
  assert.equal(skipReason({ ...base, enabled: false }), "disabled");
  assert.equal(skipReason({ ...base, scheme: "output" }), "scheme");
  assert.equal(skipReason({ ...base, languageId: "typescript" }), "language");
  assert.equal(skipReason({ ...base, length: DEFAULT_MAX_DOCUMENT_CHARS + 1 }), "size");
  assert.equal(skipReason({ ...base, scheme: "untitled" }), undefined);
  assert.equal(skipReason({ ...base, scheme: "vscode-vfs", languageId: "plaintext" }), undefined);
});

test("debounce waits 300ms and keeps the latest call per key", () => {
  const pending = new Map<number, { callback: () => void; delayMs: number }>();
  let nextId = 1;
  const timer: Timer = {
    set(callback, delayMs) {
      const id = nextId++;
      pending.set(id, {
        delayMs,
        callback: () => {
          pending.delete(id);
          callback();
        },
      });
      return id;
    },
    clear(handle) {
      pending.delete(handle as number);
    },
  };
  const debounced = createDebouncedByKey(DEBOUNCE_MS, timer);
  const calls: string[] = [];
  debounced.schedule("doc-a", () => calls.push("first"));
  debounced.schedule("doc-a", () => calls.push("second"));
  debounced.schedule("doc-b", () => calls.push("other"));
  assert.equal(DEBOUNCE_MS, 300);
  assert.equal(pending.size, 2);
  for (const entry of pending.values()) assert.equal(entry.delayMs, 300);
  for (const entry of [...pending.values()]) entry.callback();
  assert.deepEqual(calls, ["second", "other"]);
  assert.equal(pending.size, 0);
});

test("cancelling a debounced check drops it", () => {
  let cleared = 0;
  let ran = false;
  const timer: Timer = {
    set() {
      return { id: 1 };
    },
    clear() {
      cleared++;
    },
  };
  const debounced = createDebouncedByKey(DEBOUNCE_MS, timer);
  debounced.schedule("doc", () => {
    ran = true;
  });
  debounced.cancel("doc");
  debounced.dispose();
  assert.equal(cleared, 1);
  assert.equal(ran, false);
});

test("word list edits trim, dedupe, and remove words that left both lists", () => {
  const previous = new Set(["আমি", "তুমি"]);
  const edited = wordListEdits(previous, [" তুমি ", "তুমি", "", "সে"]);
  assert.deepEqual(edited.add, ["সে"]);
  assert.deepEqual(edited.remove, ["আমি"]);
  assert.deepEqual([...edited.next], ["তুমি", "সে"]);

  const shared = wordListEdits(new Set(["আমি"]), ["আমি", "আমি"]);
  assert.deepEqual(shared.add, []);
  assert.deepEqual(shared.remove, []);
});

test("extension manifest matches the published commands and defaults", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    name: string;
    displayName: string;
    publisher: string;
    license: string;
    main: string;
    browser: string;
    engines: { vscode: string };
    scripts: { build: string; watch: string; package: string; test: string };
    contributes: {
      commands: { command: string; title: string; category: string }[];
      configuration: { properties: Record<string, { default?: unknown; scope?: string }> };
    };
  };
  assert.equal(manifest.name, "bengali-spell-checker-vscode");
  assert.equal(manifest.displayName, "Bengali Spell Checker");
  assert.equal(manifest.publisher, "habibium");
  assert.equal(manifest.license, "GPL-3.0-only");
  assert.equal(manifest.engines.vscode, "^1.146.0");
  assert.equal(manifest.main, "./dist/extension.js");
  assert.equal(manifest.browser, "./dist/extension.web.js");
  assert.equal(manifest.scripts.package, "vsce package --no-dependencies");
  assert.deepEqual(
    manifest.contributes.commands.map((command) => `${command.category}: ${command.title}`),
    [
      "Bengali Spell Checker: Check current document",
      "Bengali Spell Checker: Toggle",
      "Bengali Spell Checker: Add word",
    ],
  );
  const properties = manifest.contributes.configuration.properties;
  assert.equal(properties["bengaliSpellChecker.enabled"]?.default, true);
  assert.deepEqual(properties["bengaliSpellChecker.languages"]?.default, [...DEFAULT_LANGUAGES]);
  assert.equal(properties["bengaliSpellChecker.severity"]?.default, "Information");
  assert.equal(properties["bengaliSpellChecker.maxDocumentSize"]?.default, DEFAULT_MAX_DOCUMENT_CHARS);
  assert.deepEqual(properties["bengaliSpellChecker.userWords"]?.default, []);
  assert.equal(properties["bengaliSpellChecker.userWords"]?.scope, "application");
  assert.deepEqual(properties["bengaliSpellChecker.ignoreWords"]?.default, []);
  assert.equal(properties["bengaliSpellChecker.ignoreWords"]?.scope, "window");
  assert.equal(properties["bengaliSpellChecker.strict"]?.default, false);
});
