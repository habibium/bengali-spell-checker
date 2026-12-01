import { initSync } from "../wasm/bengali_spell_checker_wasm.js";
import {
  createSpellChecker as createSpellCheckerWithWasm,
  noteWasmInitialized,
  type DictionaryData,
  type SpellChecker,
  type SpellCheckerOptions,
} from "./checker.ts";

let packaged = false;

function initPackagedWasm(): void {
  if (packaged) return;
  const fs = (
    process as typeof process & { getBuiltinModule(id: "node:fs"): typeof import("node:fs") }
  ).getBuiltinModule("node:fs");
  // A variable keeps bundlers from treating this as a static asset.
  const file = "../wasm/bengali_spell_checker_wasm_bg.wasm";
  initSync({ module: fs.readFileSync(new URL(file, import.meta.url)) });
  noteWasmInitialized();
  packaged = true;
}

export async function createSpellChecker(
  dictionary: DictionaryData,
  options?: SpellCheckerOptions,
): Promise<SpellChecker> {
  if (options?.wasm === undefined && typeof process !== "undefined" && process.versions?.node) {
    initPackagedWasm();
  }
  return createSpellCheckerWithWasm(dictionary, options);
}

export type {
  DictionaryData,
  Misspelling,
  SpellChecker,
  SpellCheckerOptions,
  WasmSource,
} from "./checker.ts";
export { normalize } from "./normalize.ts";
export { tokenize, type Token } from "./tokenize.ts";
