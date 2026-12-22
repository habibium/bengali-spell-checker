/// <reference lib="webworker" />
import { createSpellChecker, type DictionaryData, type SpellChecker } from "bengali-spell-checker";
import type { Flag, Inbound, Outbound, Request } from "./messages.ts";

declare const self: DedicatedWorkerGlobalScope;

let checker: SpellChecker | null = null;
let chain: Promise<void> = Promise.resolve();

self.addEventListener("message", (event: MessageEvent<Inbound>) => {
  const message = event.data;
  chain = chain.then(async () => {
    let reply: Outbound;
    try {
      reply = { id: message.id, ok: true, value: await handle(message) };
    } catch (error) {
      reply = { id: message.id, ok: false, error: String(error) };
    }
    self.postMessage(reply);
  });
});

async function handle(message: Request): Promise<unknown> {
  switch (message.type) {
    case "init":
      checker = await load(message.pack);
      return null;
    case "check":
      return classify(requireChecker(), message.texts, message.strict);
    case "suggest": {
      const engine = requireChecker();
      engine.setStrict(message.strict);
      return engine.suggest(message.word, 6);
    }
  }
}

/** The pack is gzip over: header length (u32), JSON header of [name, size] pairs, then the files. */
async function load(pack: ArrayBuffer): Promise<SpellChecker> {
  const stream = new Blob([pack]).stream().pipeThrough(new DecompressionStream("gzip"));
  const raw = await new Response(stream).arrayBuffer();
  const headerLength = new DataView(raw).getUint32(0);
  const decoder = new TextDecoder();
  const header = JSON.parse(decoder.decode(new Uint8Array(raw, 4, headerLength))) as [string, number][];
  let offset = 4 + headerLength;
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const [name, size] of header) {
    files.set(name, new Uint8Array(raw, offset, size));
    offset += size;
  }
  const text = (name: string) => decoder.decode(files.get(name));
  const dictionary: DictionaryData = {
    aff: text("aff"),
    dic: text("dic"),
    freq: text("freq"),
    variants: text("variants"),
    removals: text("removals"),
    names: text("names"),
    compounds: text("compounds"),
  };
  return createSpellChecker(dictionary, { wasm: files.get("wasm")! });
}

// Variants are flagged only in strict mode, so a second pass tells them apart from real errors.
function classify(engine: SpellChecker, texts: string[], strict: boolean): Flag[][] {
  engine.setStrict(false);
  const errors = texts.map((text) => engine.check(text));
  if (!strict) return errors.map((found) => found.map(({ start, word }) => ({ start, word, kind: "error" })));
  engine.setStrict(true);
  return texts.map((text, index) => {
    const errorAt = new Set(errors[index].map((token) => token.start));
    return engine.check(text).map(({ start, word }) => ({ start, word, kind: errorAt.has(start) ? "error" : "variant" }));
  });
}

function requireChecker(): SpellChecker {
  if (!checker) throw new Error("The dictionary is not loaded");
  return checker;
}
