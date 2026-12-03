import {
  createSpellChecker as createSpellCheckerWithWasm,
  type SpellChecker,
  type SpellCheckerOptions,
} from "./checker.ts";

export {
  createSpellChecker,
  type DictionaryData,
  type Misspelling,
  type SpellChecker,
  type SpellCheckerOptions,
  type WasmSource,
} from "./checker.ts";
export { normalize } from "./normalize.ts";
export { tokenize, type Token } from "./tokenize.ts";

function fileUrl(directory: string | URL, name: string): string | URL {
  if (directory instanceof URL) {
    const base = directory.href.endsWith("/") ? directory : new URL(`${directory.href}/`);
    return new URL(name, base);
  }
  return `${directory.replace(/\/?$/, "/")}${name}`;
}

async function textIfOk(url: string | URL): Promise<string | undefined> {
  const response = await fetch(url);
  if (!response.ok) return undefined;
  return response.text();
}

/** Fetch `bn_BD.aff` and `bn_BD.dic` from `directory`, plus frequency, variants, removals, names, and compound heads when those URLs respond. */
export async function loadSpellChecker(
  directory: string | URL,
  options?: SpellCheckerOptions,
): Promise<SpellChecker> {
  const affUrl = fileUrl(directory, "bn_BD.aff");
  const dicUrl = fileUrl(directory, "bn_BD.dic");
  const [affRes, dicRes, freq, variants, removals, names, compounds] = await Promise.all([
    fetch(affUrl),
    fetch(dicUrl),
    textIfOk(fileUrl(directory, "bn_BD.freq")),
    textIfOk(fileUrl(directory, "bn_BD.variants")),
    textIfOk(fileUrl(directory, "bn_BD.removals")),
    textIfOk(fileUrl(directory, "bn_BD.names")),
    textIfOk(fileUrl(directory, "bn_BD.compounds")),
  ]);
  if (!affRes.ok || !dicRes.ok) {
    throw new Error("failed to load bn_BD.aff and bn_BD.dic");
  }
  const [aff, dic] = await Promise.all([affRes.text(), dicRes.text()]);
  return createSpellCheckerWithWasm({ aff, dic, freq, variants, removals, names, compounds }, options);
}
