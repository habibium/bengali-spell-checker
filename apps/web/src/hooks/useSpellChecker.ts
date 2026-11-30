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

export function useSpellChecker() {
  const [checker, setChecker] = useState<SpellChecker | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        const responses = await Promise.all([
          fetch("/bn_BD/bn_BD.aff"),
          fetch("/bn_BD/bn_BD.dic"),
          fetch("/bn_BD/bengali_spell_checker_wasm_bg.wasm"),
        ]);
        if (responses.some((r) => !r.ok)) throw new Error("Failed to load dictionary files");
        const [aff, dic] = await Promise.all([responses[0].text(), responses[1].text()]);
        const loaded = await createSpellChecker({ aff, dic }, { wasm: responses[2] });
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
      return tokenize(text).map((token) => {
        const isCorrect = checker.correct(token.word);
        return { ...token, isCorrect, suggestions: isCorrect ? [] : checker.suggest(token.word) };
      });
    },
    [checker],
  );

  const getWordCount = useCallback((text: string) => tokenize(text).length, []);

  const getErrorCount = useCallback(
    (text: string) => (checker ? checker.check(text).length : 0),
    [checker],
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
