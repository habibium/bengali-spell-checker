import nspell from "nspell";
import { normalize } from "./normalize.ts";
import { tokenize, type Token } from "./tokenize.ts";

export interface DictionaryData {
  aff: string;
  dic: string;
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
}

const SUGGESTION_CACHE_LIMIT = 1000;

/** Build a checker from a dictionary produced by `build:dictionary`. */
export function createSpellChecker(dictionary: DictionaryData): SpellChecker {
  const engine = nspell(dictionary.aff, dictionary.dic);
  const suggestionCache = new Map<string, string[]>();

  const correct = (word: string) => engine.correct(normalize(word));

  return {
    correct,
    suggest(word, limit = 8) {
      const key = normalize(word);
      let suggestions = suggestionCache.get(key);
      if (!suggestions) {
        if (suggestionCache.size >= SUGGESTION_CACHE_LIMIT) suggestionCache.clear();
        suggestions = engine.suggest(key);
        suggestionCache.set(key, suggestions);
      }
      return suggestions.slice(0, limit);
    },
    check(text) {
      return tokenize(text).filter((token) => {
        if (correct(token.word)) return false;
        // The tokenizer drops ASCII ".", so the dictionary form of ডা. is the token plus that dot.
        return text[token.end] !== "." || !correct(token.word + ".");
      });
    },
    add(word) {
      engine.add(normalize(word));
      suggestionCache.clear();
    },
    remove(word) {
      engine.remove(normalize(word));
      suggestionCache.clear();
    },
  };
}
