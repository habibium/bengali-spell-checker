/** UTF-16 code-unit position. Line breaks match VS Code: a CRLF pair stays on the line it ends. */
export interface LinePosition {
  line: number;
  character: number;
}

export interface TextRange {
  start: LinePosition;
  end: LinePosition;
}

export const DEBOUNCE_MS = 300;

export const DEFAULT_MAX_DOCUMENT_CHARS = 1_000_000;

export const DEFAULT_LANGUAGES = [
  "plaintext",
  "markdown",
  "latex",
  "html",
  "restructuredtext",
  "git-commit",
] as const;

const CHECKABLE_SCHEMES = new Set(["file", "untitled", "vscode-vfs"]);

export type SkipReason = "disabled" | "scheme" | "language" | "size";

export function isLanguageEnabled(languageId: string, languages: readonly string[]): boolean {
  for (const language of languages) {
    if (language === "*" || language === languageId) return true;
  }
  return false;
}

export function exceedsSizeLimit(length: number, maxChars: number): boolean {
  return length > maxChars;
}

export function isCheckableScheme(scheme: string): boolean {
  return CHECKABLE_SCHEMES.has(scheme);
}

export function skipReason(input: {
  enabled: boolean;
  languageId: string;
  languages: readonly string[];
  length: number;
  maxChars: number;
  scheme: string;
}): SkipReason | undefined {
  if (!input.enabled) return "disabled";
  if (!isCheckableScheme(input.scheme)) return "scheme";
  if (!isLanguageEnabled(input.languageId, input.languages)) return "language";
  if (exceedsSizeLimit(input.length, input.maxChars)) return "size";
  return undefined;
}

export function positionAtUtf16(text: string, offset: number): LinePosition {
  const clamped = Math.max(0, Math.min(offset, text.length));
  const lineStarts = lineStartsOf(text);
  if (lineStarts.length === 0) return { line: 0, character: clamped };
  let low = 0;
  let high = lineStarts.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((lineStarts[mid] ?? 0) > clamped) high = mid;
    else low = mid + 1;
  }
  const line = low - 1;
  return { line, character: clamped - (lineStarts[line] ?? 0) };
}

export function rangeFromUtf16Offsets(text: string, start: number, end: number): TextRange {
  return { start: positionAtUtf16(text, start), end: positionAtUtf16(text, end) };
}

export interface Timer {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
}

export function createDebouncedByKey(delayMs: number, timer: Timer) {
  const handles = new Map<string, unknown>();
  return {
    schedule(key: string, fn: () => void) {
      const existing = handles.get(key);
      if (existing !== undefined) timer.clear(existing);
      const handle = timer.set(() => {
        handles.delete(key);
        fn();
      }, delayMs);
      handles.set(key, handle);
    },
    cancel(key: string) {
      const existing = handles.get(key);
      if (existing === undefined) return;
      timer.clear(existing);
      handles.delete(key);
    },
    dispose() {
      for (const handle of handles.values()) timer.clear(handle);
      handles.clear();
    },
  };
}

export function wordListEdits(
  previous: ReadonlySet<string>,
  words: readonly string[],
): { add: string[]; remove: string[]; next: Set<string> } {
  const next = new Set<string>();
  for (const word of words) {
    const trimmed = word.trim();
    if (trimmed.length > 0) next.add(trimmed);
  }
  const add: string[] = [];
  const remove: string[] = [];
  for (const word of next) {
    if (!previous.has(word)) add.push(word);
  }
  for (const word of previous) {
    if (!next.has(word)) remove.push(word);
  }
  return { add, remove, next };
}

function lineStartsOf(text: string): number[] {
  const lineStarts: number[] = [];
  let isLineStart = true;
  for (let i = 0; i < text.length; i++) {
    if (isLineStart) {
      lineStarts.push(i);
      isLineStart = false;
    }
    const code = text.charCodeAt(i);
    isLineStart = code === 10 || code === 13;
    if (code === 13 && i + 1 < text.length && text.charCodeAt(i + 1) === 10) i++;
  }
  if (isLineStart && text.length > 0) lineStarts.push(text.length);
  return lineStarts;
}
