/// <reference lib="webworker" />
import { createSpellChecker, type SpellChecker } from "bengali-spell-checker";
import type { Flag } from "../shared/protocol.ts";
import type { WorkerInbound, WorkerOutbound } from "./messages.ts";

declare const self: DedicatedWorkerGlobalScope;

let checker: SpellChecker | null = null;
let chain: Promise<void> = Promise.resolve();

self.addEventListener("message", (event: MessageEvent<WorkerInbound>) => {
  const message = event.data;
  chain = chain
    .catch(() => undefined)
    .then(() => handle(message))
    .catch((error: unknown) => {
      post({ id: message.id, ok: false, error: error instanceof Error ? error.message : "Spell checker failed" });
    });
});

function post(message: WorkerOutbound): void {
  self.postMessage(message);
}

async function handle(message: WorkerInbound): Promise<void> {
  switch (message.type) {
    case "init":
      await load(message.words);
      post({ id: message.id, ok: true, value: null });
      return;
    case "check":
      post({ id: message.id, ok: true, value: classify(message.text, message.strict) });
      return;
    case "suggest": {
      const engine = requireChecker();
      engine.setStrict(message.strict);
      post({ id: message.id, ok: true, value: engine.suggest(message.word, 6) });
      return;
    }
    case "add":
      for (const word of message.words) requireChecker().add(word);
      post({ id: message.id, ok: true, value: null });
      return;
    default: {
      const unreachable: never = message;
      throw new Error(`Unknown message ${JSON.stringify(unreachable)}`);
    }
  }
}

async function load(words: string[]): Promise<void> {
  const [aff, dic, wasm, freq, variants, removals, names, compounds] = await Promise.all([
    text("../dictionary/bn_BD.aff"),
    text("../dictionary/bn_BD.dic"),
    file("./bengali_spell_checker_wasm_bg.wasm"),
    text("../dictionary/bn_BD.freq"),
    text("../dictionary/bn_BD.variants"),
    text("../dictionary/bn_BD.removals"),
    text("../dictionary/bn_BD.names"),
    text("../dictionary/bn_BD.compounds"),
  ]);
  checker = await createSpellChecker({ aff, dic, freq, variants, removals, names, compounds }, { wasm });
  for (const word of words) if (word.trim()) checker.add(word);
}

// Variants are flagged only in strict mode, so a second pass tells them apart from real errors.
function classify(text: string, strict: boolean): Flag[] {
  const engine = requireChecker();
  engine.setStrict(false);
  const errors = engine.check(text);
  if (!strict) return errors.map((token) => ({ from: token.start, to: token.end, word: token.word, kind: "error" }));
  engine.setStrict(true);
  const errorAt = new Set(errors.map((token) => token.start));
  return engine.check(text).map((token) => ({
    from: token.start,
    to: token.end,
    word: token.word,
    kind: errorAt.has(token.start) ? "error" : "variant",
  }));
}

function requireChecker(): SpellChecker {
  if (!checker) throw new Error("The dictionary is not loaded");
  return checker;
}

async function file(path: string): Promise<Response> {
  const response = await fetch(new URL(path, self.location.href));
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response;
}

async function text(path: string): Promise<string> {
  return (await file(path)).text();
}
