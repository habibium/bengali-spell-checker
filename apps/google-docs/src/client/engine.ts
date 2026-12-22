import type { Flag, Inbound, Outbound, Request } from "../worker/messages.ts";
import type { Server } from "./server.ts";

declare const ENGINE_PARTS: number;
declare const ENGINE_SHA256: string;

const CACHE = "bnspell-engine";

export class Engine {
  private readonly worker: Worker;
  private readonly waiting = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>();
  private nextId = 0;

  constructor(source: string) {
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    this.worker = new Worker(url);
    this.worker.addEventListener("message", (event: MessageEvent<Outbound>) => {
      const reply = event.data;
      const caller = this.waiting.get(reply.id);
      this.waiting.delete(reply.id);
      if (reply.ok) caller?.resolve(reply.value as never);
      else caller?.reject(new Error(reply.error));
    });
    this.worker.addEventListener("error", (event) => {
      for (const { reject } of this.waiting.values()) reject(new Error(event.message || "The worker failed"));
      this.waiting.clear();
    });
  }

  async load(server: Server): Promise<void> {
    await this.send({ type: "init", pack: await loadPack(server) });
  }

  check(texts: string[], strict: boolean): Promise<Flag[][]> {
    return this.send({ type: "check", texts, strict });
  }

  suggest(word: string, strict: boolean): Promise<string[]> {
    return this.send({ type: "suggest", word, strict });
  }

  stop(): void {
    this.worker.terminate();
  }

  private send(request: Request): Promise<never> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      const transfer = request.type === "init" ? [request.pack] : [];
      this.worker.postMessage({ ...request, id } satisfies Inbound, transfer);
    });
  }
}

/** The engine and dictionary come from the add-on's own files, then from this browser's cache. */
async function loadPack(server: Server): Promise<ArrayBuffer> {
  const key = new URL(`/engine-${ENGINE_SHA256}`, self.origin).href;
  // Storage can be blocked in a third-party frame. The add-on works without it, only slower to open.
  const cache = await caches.open(CACHE).catch(() => null);
  const cached = await cache?.match(key).then((hit) => hit?.arrayBuffer()).catch(() => undefined);
  if (cached && (await isIntact(cached))) return cached;

  const parts = await Promise.all(Array.from({ length: ENGINE_PARTS }, (_, index) => server.enginePart(index)));
  const pack = decode(parts);
  if (!(await isIntact(pack))) throw new Error("The engine files are damaged");
  if (cache) {
    const stale = await cache.keys().catch(() => []);
    await Promise.all(stale.map((request) => cache.delete(request))).catch(() => undefined);
    await cache.put(key, new Response(pack.slice(0))).catch(() => undefined);
  }
  return pack;
}

function decode(parts: string[]): ArrayBuffer {
  const binary = atob(parts.join("").replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function isIntact(pack: ArrayBuffer): Promise<boolean> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", pack));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("") === ENGINE_SHA256;
}
