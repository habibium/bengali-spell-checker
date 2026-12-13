export type WorkerInbound =
  | { id: number; type: "init"; words: string[] }
  | { id: number; type: "check"; text: string; strict: boolean }
  | { id: number; type: "suggest"; word: string; strict: boolean }
  | { id: number; type: "add"; words: string[] };

export type WorkerOutbound = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string };

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
export type WorkerRequest = WithoutId<WorkerInbound>;
