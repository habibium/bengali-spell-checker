import { readFile } from "node:fs/promises";
import { createSpellChecker, type SpellChecker } from "./checker.ts";

export * from "./index.ts";

/** Directory holding the bundled `bn_BD.aff` and `bn_BD.dic`. */
export const dictionaryDirectory = new URL("../dictionary/", import.meta.url);

/** Load the bundled dictionary from disk. Takes a few seconds and ~0.5 GB of heap. */
export async function loadSpellChecker(): Promise<SpellChecker> {
  const [aff, dic] = await Promise.all([
    readFile(new URL("bn_BD.aff", dictionaryDirectory), "utf8"),
    readFile(new URL("bn_BD.dic", dictionaryDirectory), "utf8"),
  ]);
  return createSpellChecker({ aff, dic });
}
