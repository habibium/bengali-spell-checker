export interface Token {
  /** The word exactly as it appears in the input. */
  word: string;
  /** UTF-16 offsets into the input, end exclusive. */
  start: number;
  end: number;
}

// Digits are part of the run so "১০টি" stays one token and is skipped below.
// U+09F2–U+09FE are signs (DW Bangla's full stop is U+09F7). U+09F0/U+09F1 are letters.
const RUN = /[0-9\u0980-\u09F1\u09FF\u200C\u200D]+/g;
const DIGIT = /[0-9\u09E6-\u09EF]/;
const LETTER = /[\u0985-\u09B9\u09CE\u09DC-\u09DF\u09F0\u09F1]/;

/** Bengali words in `text`, skipping numbers and runs without a letter. */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(RUN)) {
    const word = match[0];
    if (DIGIT.test(word) || !LETTER.test(word)) continue;
    tokens.push({ word, start: match.index, end: match.index + word.length });
  }
  return tokens;
}
