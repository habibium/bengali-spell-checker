import { once } from "node:events";
import { createWriteStream, readFileSync } from "node:fs";
import { join } from "node:path";
import nspell from "nspell";
import { normalize } from "../src/normalize.ts";

// nspell keeps every expanded form on `data`. The public types don't expose it.
interface ExpandedDictionary {
  data: Record<string, unknown>;
  correct(word: string): boolean;
}

const dictionaryDir = join(import.meta.dirname, "..", "dictionary");
const aff = readFileSync(join(dictionaryDir, "bn_BD.aff"), "utf8");
const dic = readFileSync(join(dictionaryDir, "bn_BD.dic"), "utf8");

const started = performance.now();
const engine = nspell(aff, dic) as unknown as ExpandedDictionary;
const seen = new Set<string>();
for (const key of Object.keys(engine.data)) seen.add(normalize(key));
const words = [...seen].sort();

let nonBmp = 0;
for (const word of words) {
  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdfff) nonBmp++;
  }
}
// JS string order is UTF-16 code-unit order. That matches the UTF-8 byte order
// fst requires only while every form is in the BMP.
if (nonBmp > 0) {
  throw new Error(`${nonBmp} forms contain non-BMP characters`);
}

const outPath = join(dictionaryDir, "forms.txt");
const stream = createWriteStream(outPath);
let rejected = 0;
for (let i = 0; i < words.length; i++) {
  const word = words[i];
  if (word.includes("\n") || word.includes("\r")) {
    throw new Error("form contains a newline");
  }
  if (!engine.correct(word)) rejected++;
  if (i > 0 && i % 1_000_000 === 0) console.error(`correct ${i}`);
  if (!stream.write(`${word}\n`)) await once(stream, "drain");
}
stream.end();
await once(stream, "finish");

const seconds = (performance.now() - started) / 1000;
console.log(`forms ${words.length}`);
console.log(`nspell_rejected ${rejected}`);
console.log(`seconds ${seconds.toFixed(1)}`);
