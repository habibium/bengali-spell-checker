import type { Flag, Inbound, Outbound } from "./protocol.ts";

export class Stopped extends Error {
  constructor() {
    super("Stopped");
    this.name = "Stopped";
  }
}

type Pending = {
  resolve: (message: Outbound) => void;
  reject: (error: Error) => void;
};

type Request =
  | { type: "init"; words: string[] }
  | { type: "check"; text: string; strict: boolean }
  | { type: "suggest"; word: string; strict: boolean }
  | { type: "add"; word: string };

function inbound(message: Request, id: number): Inbound {
  switch (message.type) {
    case "init":
      return { id, type: "init", words: message.words };
    case "check":
      return { id, type: "check", text: message.text, strict: message.strict };
    case "suggest":
      return { id, type: "suggest", word: message.word, strict: message.strict };
    case "add":
      return { id, type: "add", word: message.word };
    default: {
      const unreachable: never = message;
      return unreachable;
    }
  }
}

export class SpellClient {
  private worker: Worker;
  private pending = new Map<number, Pending>();
  private seq = 0;
  private stopped = false;
  private readyPromise: Promise<void>;

  constructor(words: string[]) {
    this.worker = this.spawn();
    this.readyPromise = this.init(words);
  }

  get ready(): Promise<void> {
    return this.readyPromise;
  }

  check(text: string, strict: boolean): Promise<Flag[]> {
    return this.ready.then(() =>
      this.send({ type: "check", text, strict }, 20_000).then((message) => {
        if (message.type !== "check") throw new Error("Unexpected spell checker response");
        return message.flags;
      }),
    );
  }

  suggest(word: string, strict: boolean): Promise<string[]> {
    return this.ready.then(() =>
      this.send({ type: "suggest", word, strict }, 15_000).then((message) => {
        if (message.type !== "suggest") throw new Error("Unexpected spell checker response");
        return message.suggestions;
      }),
    );
  }

  add(word: string): Promise<void> {
    return this.ready.then(() => this.send({ type: "add", word }, 15_000).then(() => undefined));
  }

  restart(words: string[]): Promise<void> {
    this.rejectAll(new Stopped());
    this.worker.terminate();
    this.stopped = false;
    this.worker = this.spawn();
    this.readyPromise = this.init(words);
    return this.readyPromise;
  }

  dispose(): void {
    this.stopped = true;
    this.rejectAll(new Stopped());
    this.worker.terminate();
  }

  private init(words: string[]): Promise<void> {
    return this.send({ type: "init", words }, 60_000).then(() => undefined);
  }

  private spawn(): Worker {
    const worker = new Worker(new URL("../worker/spell.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<Outbound>) => {
      const message = event.data;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.type === "error") pending.reject(new Error(message.message));
      else pending.resolve(message);
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || "The spell checker stopped");
      this.rejectAll(error);
    };
    return worker;
  }

  private send(message: Request, timeoutMs: number): Promise<Outbound> {
    if (this.stopped) return Promise.reject(new Stopped());
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("The spell checker took too long to respond."));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.worker.postMessage(inbound(message, id));
    });
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }
}
