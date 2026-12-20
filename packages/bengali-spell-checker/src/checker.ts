import init, {
  initSync,
  SpellChecker as WasmSpellChecker,
} from "../wasm/bengali_spell_checker_wasm.js";
import type { Token } from "./tokenize.ts";

// The package tsconfig has no DOM lib. Node and browsers still provide this global.
declare const WebAssembly: {
  Module: abstract new (...args: never[]) => WasmModule;
};

interface WasmModule {
  readonly __brand?: "WebAssembly.Module";
}

export interface DictionaryData {
  aff: string;
  dic: string;
  /** `word<TAB>count` lines. Absent when the dictionary has no frequency table. */
  freq?: string;
  /** `variant<TAB>standard` lines. Absent when the dictionary ships no variant table. */
  variants?: string;
  /** Exact surface forms to forbid. Absent when the dictionary ships no removals. */
  removals?: string;
  /** Proper-name tokens, one per line. Absent when the dictionary ships no name list. */
  names?: string;
  /** Productive compound heads, one per line. Absent when the dictionary ships no compound list. */
  compounds?: string;
}

export type Misspelling = Token;

export interface SpellChecker {
  /** Whether one word is spelled correctly. Input is normalized first. */
  correct(word: string): boolean;
  /** Suggestions for a misspelled word, best first, in normalized (NFC) form. */
  suggest(word: string, limit?: number): string[];
  /** Misspelled words in `text`, with offsets into the original text. */
  check(text: string): Misspelling[];
  /** Accept a word for the lifetime of this checker, e.g. from a user dictionary. */
  add(word: string): void;
  remove(word: string): void;
  /** Flag variants and suggest the Bangla Academy form. On by default; `false` accepts widely used variants. */
  setStrict(strict: boolean): void;
}

/** Where to load the WebAssembly module from. Node reads the packaged file when this is omitted. */
export type WasmSource = string | URL | Response | ArrayBuffer | ArrayBufferView | WasmModule;

export interface SpellCheckerOptions {
  wasm?: WasmSource;
  /** Bangla Academy strict mode. Defaults to `true`; `false` accepts widely used variants. */
  strict?: boolean;
}

// First successful init wins; a later `wasm` option is ignored.
let wasmReady: Promise<void> | undefined;

/** Node calls this after `initSync` so `createSpellChecker` does not load the module again. */
export function noteWasmInitialized(): void {
  wasmReady ??= Promise.resolve();
}

function isSyncSource(source: WasmSource): source is ArrayBuffer | ArrayBufferView | WasmModule {
  if (typeof source === "string" || source instanceof URL) return false;
  if (typeof Response !== "undefined" && source instanceof Response) return false;
  return source instanceof WebAssembly.Module || source instanceof ArrayBuffer || ArrayBuffer.isView(source);
}

async function initFrom(source: WasmSource | undefined): Promise<void> {
  if (source === undefined) {
    // The generated glue has no default module path, so a caller must pass one
    // or initialize the module (Node does this with initSync) beforehand.
    throw new Error("WebAssembly module is not initialized");
  }
  if (isSyncSource(source)) {
    initSync({ module: source });
    return;
  }
  await init({ module_or_path: source });
}

function wrap(engine: WasmSpellChecker): SpellChecker {
  return {
    correct(word) {
      return engine.correct(word);
    },
    suggest(word, limit = 8) {
      return engine.suggest(word, limit) as string[];
    },
    check(text) {
      return engine.check(text) as Misspelling[];
    },
    add(word) {
      engine.add(word);
    },
    remove(word) {
      engine.remove(word);
    },
    setStrict(strict) {
      engine.setStrict(strict);
    },
  };
}

/** Build a checker from a dictionary produced by `build:dictionary`. */
export async function createSpellChecker(
  dictionary: DictionaryData,
  options?: SpellCheckerOptions,
): Promise<SpellChecker> {
  if (!wasmReady) {
    wasmReady = initFrom(options?.wasm).catch((error: unknown) => {
      wasmReady = undefined;
      throw error;
    });
  }
  await wasmReady;
  const engine = new WasmSpellChecker(
    dictionary.aff,
    dictionary.dic,
    dictionary.freq,
    dictionary.variants,
    dictionary.removals,
    dictionary.names,
    dictionary.compounds,
  );
  engine.setStrict(options?.strict ?? true);
  return wrap(engine);
}
