export type FlagKind = "error" | "variant";

export interface Flag {
  from: number;
  to: number;
  word: string;
  kind: FlagKind;
}

export type Inbound =
  | { id: number; type: "init"; words: string[] }
  | { id: number; type: "check"; text: string; strict: boolean }
  | { id: number; type: "suggest"; word: string; strict: boolean }
  | { id: number; type: "add"; word: string };

export type Outbound =
  | { id: number; type: "ok" }
  | { id: number; type: "check"; flags: Flag[] }
  | { id: number; type: "suggest"; suggestions: string[] }
  | { id: number; type: "error"; message: string };
