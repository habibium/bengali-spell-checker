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

/** Directory holding the bundled dictionary files. */
export const dictionaryDirectory = new URL("../dictionary/", import.meta.url);

async function readOptional(url: URL): Promise<string | undefined> {
  try {
    return await readFile(url, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** Load the bundled dictionary from disk, including frequency, variants, removals, names, and compound heads when those files were built. */
export async function loadSpellChecker(options?: SpellCheckerOptions): Promise<SpellChecker> {
  const [aff, dic, freq, variants, removals, names, compounds] = await Promise.all([
    readFile(new URL("bn_BD.aff", dictionaryDirectory), "utf8"),
    readFile(new URL("bn_BD.dic", dictionaryDirectory), "utf8"),
    readOptional(new URL("bn_BD.freq", dictionaryDirectory)),
    readOptional(new URL("bn_BD.variants", dictionaryDirectory)),
    readOptional(new URL("bn_BD.removals", dictionaryDirectory)),
    readOptional(new URL("bn_BD.names", dictionaryDirectory)),
    readOptional(new URL("bn_BD.compounds", dictionaryDirectory)),
  ]);
  return createSpellChecker({ aff, dic, freq, variants, removals, names, compounds }, options);
}
