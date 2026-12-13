import type { EngineRequest, Flag } from "../shared/protocol.ts";
import type { WorkerOutbound, WorkerRequest } from "./messages.ts";

const IDLE_MS = 10 * 60_000;
const INIT_TIMEOUT_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Owns the engine worker. It starts on the first request, so a browser that never sees Bengali
 * pays nothing, and stops after ten idle minutes to give back its ~35 MB.
 */
export class EngineHost {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, Pending>();
  private seq = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private loaded = new Set<string>();
  /** A word was removed, so the next request gets a fresh engine once nothing is in flight. */
  private stale = false;

  constructor(
    private readonly workerUrl: string,
    private readonly loadWords: () => Promise<string[]>,
  ) {}

  async run(request: EngineRequest): Promise<Flag[] | string[]> {
    if (this.stale && this.pending.size === 0) this.stop(new Error("Restarting with the updated dictionary"));
    await this.start();
    this.touch();
    if (request.type === "check") {
      return (await this.send({ type: "check", text: request.text, strict: request.strict }, REQUEST_TIMEOUT_MS)) as Flag[];
    }
    return (await this.send({ type: "suggest", word: request.word, strict: request.strict }, REQUEST_TIMEOUT_MS)) as string[];
  }

  /** Bring a running engine in line with the personal dictionary. A removal needs a fresh engine. */
  async syncWords(words: string[]): Promise<void> {
    if (!this.worker) return;
    const next = new Set(words);
    const removed = [...this.loaded].some((word) => !next.has(word));
    if (removed) {
      this.stale = true;
      return;
    }
    const added = words.filter((word) => !this.loaded.has(word));
    if (added.length === 0) return;
    for (const word of added) this.loaded.add(word);
    await this.ready;
    await this.send({ type: "add", words: added }, REQUEST_TIMEOUT_MS);
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    const worker = new Worker(this.workerUrl);
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<WorkerOutbound>) => {
      const message = event.data;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.ok) pending.resolve(message.value);
      else pending.reject(new Error(message.error));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      this.stop(new Error(event.message || "The spell checker stopped"));
    };
    const ready = this.loadWords().then(async (words) => {
      this.loaded = new Set(words);
      await this.send({ type: "init", words }, INIT_TIMEOUT_MS);
    });
    this.ready = ready.catch((error: unknown) => {
      if (this.worker === worker) this.stop(error instanceof Error ? error : new Error(String(error)));
      throw error;
    });
    return this.ready;
  }

  private stop(error: Error): void {
    clearTimeout(this.idle);
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.loaded.clear();
    this.stale = false;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private touch(): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(new Error("Stopped while idle")), IDLE_MS);
  }

  private send(request: WorkerRequest, timeoutMs: number): Promise<unknown> {
    const worker = this.worker;
    if (!worker) return Promise.reject(new Error("The spell checker is not running"));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("The spell checker took too long to respond"));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      worker.postMessage({ ...request, id });
    });
  }
}
