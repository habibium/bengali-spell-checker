import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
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
  initSync({
    module: readFileSync(new URL("../wasm/bengali_spell_checker_wasm_bg.wasm", import.meta.url)),
  });
  noteWasmInitialized();
  packaged = true;
}

export async function createSpellChecker(
  dictionary: DictionaryData,
  options?: SpellCheckerOptions,
): Promise<SpellChecker> {
  if (options?.wasm === undefined) initPackagedWasm();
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

/** Directory holding the bundled `bn_BD.aff` and `bn_BD.dic`. */
export const dictionaryDirectory = new URL("../dictionary/", import.meta.url);

/** Load the bundled dictionary from disk. */
export async function loadSpellChecker(): Promise<SpellChecker> {
  const [aff, dic] = await Promise.all([
    readFile(new URL("bn_BD.aff", dictionaryDirectory), "utf8"),
    readFile(new URL("bn_BD.dic", dictionaryDirectory), "utf8"),
  ]);
  return createSpellChecker({ aff, dic });
}
