import { APP_TARGET, INSTALL_HOSTS, type Counted, type CountEvent } from "../src/site/events.ts";
import { pages } from "../src/site/i18n.ts";

const UMAMI = "https://stats.habibium.com/api/send";
const EVENTS: readonly CountEvent[] = ["view", "editor", "install"];
const TARGETS = [APP_TARGET, ...Object.values(INSTALL_HOSTS)];
const PATHS = new Set(Object.values(pages).flatMap((slug) => [`/${slug}`, `/bn/${slug}`]));
const TEXTS = ["path", "target", "from", "referrer", "title", "screen", "language"] as const;
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|facebookcatalog|python|curl|wget/i;

function parse(text: string): Counted | null {
  try {
    const body = JSON.parse(text) as Counted | null;
    if (!body || !EVENTS.includes(body.event) || TEXTS.some((name) => typeof body[name] !== "string")) return null;
    return body;
  } catch {
    return null;
  }
}

/** Umami's form of a count. The link's ?from= tag becomes the campaign source. */
export function toUmami(counted: Counted, website: string, hostname: string, ip: string | null) {
  const path = PATHS.has(counted.path) ? counted.path : "/other";
  const tagged = /^[a-z0-9-]{1,30}$/.test(counted.from);
  const elsewhere = counted.referrer !== hostname && /^[a-z0-9.-]{1,80}$/.test(counted.referrer);
  return {
    type: "event",
    payload: {
      website,
      hostname,
      url: tagged ? `${path}?utm_source=${counted.from}` : path,
      title: counted.title,
      screen: counted.screen,
      language: counted.language,
      ...(elsewhere && { referrer: `https://${counted.referrer}/` }),
      // Umami derives the day's visitor ID and the place from the address, and does not store it.
      ...(ip && { ip }),
      ...(counted.event !== "view" && { name: counted.event }),
      ...(TARGETS.includes(counted.target) && { data: { target: counted.target } }),
    },
  };
}

async function record(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
  const { hostname, origin } = new URL(request.url);
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (request.headers.get("Origin") !== origin) return new Response(null, { status: 403 });
  if (Number(request.headers.get("Content-Length") ?? Infinity) > 2048) return new Response(null, { status: 413 });
  const counted = parse(await request.text());
  if (!counted) return new Response(null, { status: 400 });

  const agent = request.headers.get("User-Agent") ?? "";
  // The preview environment has no website ID, so tests and previews are not counted.
  if (env.UMAMI_WEBSITE && agent && !BOTS.test(agent)) {
    const count = toUmami(counted, env.UMAMI_WEBSITE, hostname, request.headers.get("CF-Connecting-IP"));
    context.waitUntil(
      fetch(UMAMI, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": agent },
        body: JSON.stringify(count),
      }),
    );
  }
  return new Response(null, { status: 204 });
}

/** Static assets ignore Range, and Safari will not play a video without it. */
async function film(request: Request, env: Env): Promise<Response> {
  const asset = await env.ASSETS.fetch(new Request(request.url, { method: request.method }));
  if (asset.status !== 200) return asset;

  const headers = new Headers(asset.headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=86400");
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "");
  const condition = request.headers.get("If-Range");
  const stale = condition !== null && condition !== headers.get("ETag");
  if (request.method !== "GET" || !range || (!range[1] && !range[2]) || stale) {
    return new Response(asset.body, { headers });
  }

  const bytes = await asset.arrayBuffer();
  const size = bytes.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}

export default {
  async fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    if (pathname === "/count") return record(request, env, context);
    if (pathname.endsWith(".mp4")) return film(request, env);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
