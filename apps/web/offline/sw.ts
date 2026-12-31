/** Keeps a complete copy of the site, so every page and the editor open without a connection. */
declare const self: ServiceWorkerGlobalScope;
/** Every address in this build and the hash of its content, written by scripts/build-sw.ts. */
declare const FILES: Record<string, string>;

const CACHE = "site";
const SLOW_MS = 3000;
const LOADS_AT_ONCE = 6;
const RETRY_AFTER_MS = [1000, 4000, 15000];

const key = (path: string) => `${path}?v=${FILES[path]}`;
const isPicture = (path: string) => /\.(webp|jpg)$/.test(path);
const isPage = (path: string) => path.endsWith("/");

async function hash(body: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  return Array.from(digest.subarray(0, 4), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function store(cache: Cache, path: string): Promise<void> {
  if (await cache.match(key(path), { ignoreVary: true })) return;
  const response = await fetch(path, { cache: path.startsWith("/assets/") ? "default" : "no-cache" });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  // While a deploy spreads, the network can still answer with the previous file. Pages are exempt: the host may edit HTML.
  if (!isPage(path) && (await hash(await response.clone().arrayBuffer())) !== FILES[path]) throw new Error(`${path} is from another build`);
  await cache.put(key(path), response);
}

/** One lost file would throw away the whole copy, and mobile connections drop often. */
async function storeWithRetries(cache: Cache, path: string): Promise<void> {
  for (const delay of RETRY_AFTER_MS) {
    try {
      return await store(cache, path);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return store(cache, path);
}

async function storeAll(paths: string[], optional: boolean): Promise<void> {
  const cache = await caches.open(CACHE);
  const queue = [...paths];
  const load = async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      await storeWithRetries(cache, path).catch((error: unknown) => {
        if (!optional) throw error;
      });
    }
  };
  await Promise.all(Array.from({ length: LOADS_AT_ONCE }, load));
}

async function dropOldFiles(): Promise<void> {
  const cache = await caches.open(CACHE);
  const current = new Set(Object.keys(FILES).map((path) => new URL(key(path), self.location.origin).href));
  await Promise.all((await cache.keys()).filter((request) => !current.has(request.url)).map((request) => cache.delete(request)));
}

async function saved(path: string): Promise<Response | undefined> {
  return FILES[path] ? (await caches.open(CACHE)).match(key(path), { ignoreVary: true }) : undefined;
}

async function page(event: FetchEvent, path: string): Promise<Response> {
  const network = fetch(event.request);
  event.waitUntil(network.then(() => undefined, () => undefined));
  const copy = await saved(path);
  try {
    if (!copy) return await network;
    const slow = new Promise<undefined>((resolve) => setTimeout(resolve, SLOW_MS));
    const response = await Promise.race([network, slow]);
    return response && response.status < 500 ? response : copy;
  } catch (error) {
    if (copy) return copy;
    if (FILES[`${path}/`]) return Response.redirect(`${path}/`);
    throw error;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(storeAll(Object.keys(FILES).filter((path) => !isPicture(path)), false));
});

// No skipWaiting: a new build takes over once every tab of the old one is closed, so open tabs keep their files.
self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([dropOldFiles(), self.clients.claim()]));
});

self.addEventListener("message", (event) => {
  if (event.data === "pictures") event.waitUntil(storeAll(Object.keys(FILES).filter(isPicture), true));
});

self.addEventListener("fetch", (event) => {
  const { origin, pathname, searchParams } = new URL(event.request.url);
  if (event.request.method !== "GET" || origin !== self.location.origin) return;
  if (event.request.mode === "navigate") {
    event.respondWith(page(event, pathname));
    return;
  }
  const version = searchParams.get("v");
  if (!FILES[pathname] || isPage(pathname) || (version && version !== FILES[pathname])) return;
  event.respondWith(saved(pathname).then((copy) => copy ?? fetch(event.request)));
});
