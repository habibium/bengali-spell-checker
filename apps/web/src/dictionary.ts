const KEY = "bnspell.user-dictionary";

export function loadUserWords(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((word): word is string => typeof word === "string" && word.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveUserWords(words: string[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(words));
    return true;
  } catch {
    return false;
  }
}
