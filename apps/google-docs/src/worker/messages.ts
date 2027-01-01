export type FlagKind = "error" | "variant";

export interface Flag {
  start: number;
  word: string;
  kind: FlagKind;
}

export type Request =
  | { type: "init"; pack: ArrayBuffer }
  | { type: "check"; texts: string[]; strict: boolean }
  | { type: "suggest"; word: string; strict: boolean };

export type Inbound = Request & { id: number };
export type Outbound = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string };
