import { createSpellChecker, type SpellChecker } from "bengali-spell-checker";
import type { Flag, Inbound, Outbound } from "../spell/protocol.ts";

interface Token {
  word: string;
  start: number;
  end: number;
}

let checker: SpellChecker | null = null;
let chain: Promise<void> = Promise.resolve();

addEventListener("message", (event: Event) => {
  const message = (event as MessageEvent<Inbound>).data;
  chain = chain
    .catch(() => undefined)
    .then(() => handle(message))
    .catch((error: unknown) => {
      postMessage({
        id: message.id,
        type: "error",
        message: error instanceof Error ? error.message : "Spell checker failed",
      } satisfies Outbound);
    });
});

async function handle(message: Inbound): Promise<void> {
  switch (message.type) {
    case "init":
      await load(message.words);
      postMessage({ id: message.id, type: "ok" } satisfies Outbound);
      return;
    case "check":
      postMessage({ id: message.id, type: "check", flags: classify(message.text, message.strict) } satisfies Outbound);
      return;
    case "suggest":
      postMessage({
        id: message.id,
        type: "suggest",
        suggestions: suggestionsFor(message.word, message.strict),
      } satisfies Outbound);
      return;
    case "add":
      requireChecker().add(message.word);
      postMessage({ id: message.id, type: "ok" } satisfies Outbound);
      return;
    default: {
      const unreachable: never = message;
      throw new Error(`Unknown message ${JSON.stringify(unreachable)}`);
    }
  }
}

async function load(words: string[]): Promise<void> {
  const [aff, dic, wasm, freq, variants, removals, names, compounds] = await Promise.all([
    requiredText("/bn_BD/bn_BD.aff"),
    requiredText("/bn_BD/bn_BD.dic"),
    requiredResponse("/bn_BD/bengali_spell_checker_wasm_bg.wasm"),
    optionalText("/bn_BD/bn_BD.freq"),
    optionalText("/bn_BD/bn_BD.variants"),
    optionalText("/bn_BD/bn_BD.removals"),
    optionalText("/bn_BD/bn_BD.names"),
    optionalText("/bn_BD/bn_BD.compounds"),
  ]);
  checker = await createSpellChecker(
    { aff, dic, freq, variants, removals, names, compounds },
    { wasm },
  );
  for (const word of words) {
    if (word.trim()) checker.add(word);
  }
}

function classify(text: string, strict: boolean): Flag[] {
  const engine = requireChecker();
  engine.setStrict(false);
  const errors = engine.check(text) as Token[];
  if (!strict) return errors.map((token) => flag(token, "error"));
  engine.setStrict(true);
  const flagged = engine.check(text) as Token[];
  const errorAt = new Set(errors.map((token) => `${token.start}:${token.end}`));
  return flagged.map((token) => flag(token, errorAt.has(`${token.start}:${token.end}`) ? "error" : "variant"));
}

function suggestionsFor(word: string, strict: boolean): string[] {
  const engine = requireChecker();
  engine.setStrict(strict);
  return engine.suggest(word, 8);
}

function flag(token: Token, kind: Flag["kind"]): Flag {
  return { from: token.start, to: token.end, word: token.word, kind };
}

function requireChecker(): SpellChecker {
  if (!checker) throw new Error("The dictionary is not loaded");
  return checker;
}

async function requiredText(url: string): Promise<string> {
  const response = await requiredResponse(url);
  return response.text();
}

async function requiredResponse(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return response;
}

async function optionalText(url: string): Promise<string | undefined> {
  const response = await fetch(url);
  if (!response.ok) return undefined;
  return response.text();
}
