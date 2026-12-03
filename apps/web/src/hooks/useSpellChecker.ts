"use client";

import { createSpellChecker, tokenize, type SpellChecker } from "bengali-spell-checker";
import { useCallback, useEffect, useState } from "react";

export interface SpellCheckResult {
  word: string;
  isCorrect: boolean;
  suggestions: string[];
  start: number;
  end: number;
}

async function optionalText(url: string): Promise<string | undefined> {
  const response = await fetch(url);
  if (!response.ok) return undefined;
  return response.text();
}

export function useSpellChecker(strict: boolean) {
  const [checker, setChecker] = useState<SpellChecker | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const [affRes, dicRes, wasmRes, freq, variants, removals, names, compounds] = await Promise.all([
          fetch("/bn_BD/bn_BD.aff"),
          fetch("/bn_BD/bn_BD.dic"),
          fetch("/bn_BD/bengali_spell_checker_wasm_bg.wasm"),
          optionalText("/bn_BD/bn_BD.freq"),
          optionalText("/bn_BD/bn_BD.variants"),
          optionalText("/bn_BD/bn_BD.removals"),
          optionalText("/bn_BD/bn_BD.names"),
          optionalText("/bn_BD/bn_BD.compounds"),
        ]);
        if (!affRes.ok || !dicRes.ok || !wasmRes.ok) throw new Error("Failed to load dictionary files");
        const [aff, dic] = await Promise.all([affRes.text(), dicRes.text()]);
        const loaded = await createSpellChecker(
          { aff, dic, freq, variants, removals, names, compounds },
          { wasm: wasmRes },
        );
        if (mounted) setChecker(loaded);
      } catch (err) {
        console.error("Error loading dictionary:", err);
        if (mounted) setError(err instanceof Error ? err.message : "Unknown error");
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const checkText = useCallback(
    (text: string): SpellCheckResult[] => {
      if (!checker) return [];
      checker.setStrict(strict);
      return tokenize(text).map((token) => {
        const isCorrect = checker.correct(token.word);
        return { ...token, isCorrect, suggestions: isCorrect ? [] : checker.suggest(token.word) };
      });
    },
    [checker, strict],
  );

  const getWordCount = useCallback((text: string) => tokenize(text).length, []);

  const getErrorCount = useCallback(
    (text: string) => {
      if (!checker) return 0;
      checker.setStrict(strict);
      return checker.check(text).length;
    },
    [checker, strict],
  );

  return {
    isLoading: !checker && !error,
    error,
    checkText,
    getWordCount,
    getErrorCount,
    isReady: checker !== null,
  };
}
