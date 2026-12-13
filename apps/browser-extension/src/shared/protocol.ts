export type FlagKind = "error" | "variant";

/** A flagged word. Offsets are UTF-16, end exclusive. */
export interface Flag {
  from: number;
  to: number;
  word: string;
  kind: FlagKind;
}

export type EngineRequest =
  | { type: "check"; text: string; strict: boolean }
  | { type: "suggest"; word: string; strict: boolean };

/** Messages content scripts and the popup send to the background. */
export type BackgroundRequest =
  | EngineRequest
  | { type: "addWord"; word: string }
  | { type: "count"; count: number; reset: boolean }
  | { type: "tabCount"; tabId: number };

/** Messages the background sends to a tab's content scripts. */
export type TabRequest = { type: "ping" };

export interface TabStatus {
  enabled: boolean;
  count: number;
  /** The per-site switch key for the top frame. */
  site: string | null;
}

/** Background to offscreen document (Chrome) and back. */
export type OffscreenRequest =
  | { target: "offscreen"; type: "engine"; request: EngineRequest }
  | { target: "offscreen"; type: "words"; words: string[] };

export interface WordsRequest {
  target: "background";
  type: "words";
}

export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Runs `work` and hands its result to `sendResponse` as a `Reply`. Returns true so the channel stays open. */
export function respond<T>(work: () => Promise<T>, sendResponse: (reply: Reply<T>) => void): true {
  work().then(
    (value) => sendResponse({ ok: true, value }),
    (error: unknown) => sendResponse({ ok: false, error: errorText(error) }),
  );
  return true;
}

export function unwrap<T>(reply: Reply<T> | undefined): T {
  if (!reply) throw new Error("No response from the spell checker");
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}
