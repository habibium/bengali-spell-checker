// ZWSP, ZWNJ, ZWJ and BOM change rendering at most, never the spelling.
const INVISIBLE = /[\u200B-\u200D\uFEFF]/g;

/**
 * Canonical form used for every comparison: NFC with invisible joiners removed.
 * NFC decomposes ড় ঢ় য় (U+09DC/09DD/09DF are composition exclusions), which is
 * what keyboards produce, so dictionary and input must both go through this.
 */
export function normalize(text: string): string {
  return text.normalize("NFC").replace(INVISIBLE, "");
}
