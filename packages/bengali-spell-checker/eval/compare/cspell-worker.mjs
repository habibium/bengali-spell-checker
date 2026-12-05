// Copied next to the cspell install before it runs, so `cspell-lib` resolves.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { createTextDocument, spellCheckDocument, suggestionsForWord } from "cspell-lib";

const require = createRequire(import.meta.url);
const ext = require.resolve("@cspell/dict-bn/cspell-ext.json");
const settings = {
  language: "bn",
  dictionaries: ["bn"],
  dictionaryDefinitions: [{ name: "bn", path: join(dirname(ext), "dict/bn.trie") }],
};
const suggestOptions = {
  locale: "bn",
  dictionaries: ["bn"],
  numSuggestions: 10,
  includeTies: false,
  includeDefaultConfig: false,
};

function emit(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

async function correct(word) {
  const started = performance.now();
  const doc = createTextDocument({ uri: "inmemory://word.txt", content: word, languageId: "*", locale: "bn" });
  const checked = await spellCheckDocument(doc, { generateSuggestions: false }, settings);
  return { ok: checked.issues.length === 0, ms: performance.now() - started };
}

async function suggest(word) {
  const started = performance.now();
  const result = await suggestionsForWord(word, suggestOptions, settings);
  return { words: result.suggestions.map((item) => item.word), ms: performance.now() - started };
}

const known = await correct("বাংলা");
const unknown = await correct("ককককককককক");
if (!known.ok || unknown.ok) {
  emit({ ready: false, error: "cspell Bengali trie did not accept বাংলা and reject ককককককককক" });
  process.exit(1);
}

emit({ ready: true, detail: "cspell 10.7.0, @cspell/dict-bn 1.0.6" });

const lines = createInterface({ input: process.stdin });
for await (const line of lines) {
  if (!line.trim()) continue;
  const request = JSON.parse(line);
  try {
    if (request.op === "correct") {
      const result = await correct(request.word);
      emit({ id: request.id, correct: result.ok, ms: result.ms });
    } else if (request.op === "suggest") {
      const result = await suggest(request.word);
      emit({ id: request.id, suggestions: result.words, ms: result.ms });
    } else if (request.op === "close") {
      emit({ id: request.id, closed: true });
      break;
    } else {
      emit({ id: request.id, error: `unknown op ${request.op}` });
    }
  } catch (error) {
    emit({ id: request.id, error: error instanceof Error ? error.message : String(error) });
  }
}
