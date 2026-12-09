const DRAFT_KEY = "bnspell.draft";
const STRICT_KEY = "bnspell.strict";

export function loadDraft(): string {
  try {
    return localStorage.getItem(DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}

/** On failure the old draft is removed, so a reload never brings back stale text. */
export function saveDraft(text: string): boolean {
  try {
    if (text) localStorage.setItem(DRAFT_KEY, text);
    else localStorage.removeItem(DRAFT_KEY);
    return true;
  } catch {
    clearDraft();
    return false;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage is unavailable, so there is no draft to keep either.
  }
}

export function loadStrict(): boolean {
  try {
    return localStorage.getItem(STRICT_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveStrict(strict: boolean): void {
  try {
    if (strict) localStorage.setItem(STRICT_KEY, "1");
    else localStorage.removeItem(STRICT_KEY);
  } catch {
    // The setting still applies for this visit.
  }
}
