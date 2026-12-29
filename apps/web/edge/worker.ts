import { APP_TARGET, INSTALL_HOSTS, type Counted, type CountEvent } from "../src/site/events.ts";
import { pages } from "../src/site/i18n.ts";

const EVENTS: readonly CountEvent[] = ["view", "editor", "install"];
const TARGETS = [APP_TARGET, ...Object.values(INSTALL_HOSTS)];
const PATHS = new Set(Object.values(pages).flatMap((slug) => [`/${slug}`, `/bn/${slug}`]));
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|facebookcatalog|python|curl|wget/i;
const SITES = ["facebook", "messenger", "instagram", "whatsapp", "linkedin", "youtube", "reddit", "google", "bing"];
const ALIASES: Record<string, string> = { "t.co": "x", "x.com": "x", "twitter.com": "x", "lnkd.in": "linkedin", "fb.com": "facebook" };

const first = (agent: string, names: [RegExp, string][]) => names.find(([pattern]) => pattern.test(agent))?.[1] ?? "other";

export const browser = (agent: string) =>
  first(agent, [
    [/FBAN|FBAV|FB_IAB/, "Facebook app"],
    [/Instagram/, "Instagram app"],
    [/LinkedInApp/, "LinkedIn app"],
    [/Edg(e|A|iOS)?\//, "Edge"],
    [/OPR\/|Opera/, "Opera"],
    [/SamsungBrowser/, "Samsung Internet"],
    [/UCBrowser/, "UC Browser"],
    [/Firefox|FxiOS/, "Firefox"],
    [/Chrome|CriOS/, "Chrome"],
    [/Safari/, "Safari"],
  ]);

export const system = (agent: string) =>
  first(agent, [
    [/Android/, "Android"],
    [/iPhone|iPad|iPod/, "iOS"],
    [/Windows/, "Windows"],
    [/Mac OS X/, "macOS"],
    [/CrOS/, "ChromeOS"],
    [/Linux/, "Linux"],
  ]);

export const device = (agent: string) =>
  first(agent, [
    [/iPad|Android(?!.*Mobi)/, "tablet"],
    [/Mobi/, "phone"],
    [/./, "computer"],
  ]);

/** Where a visit came from: the link's ?from= tag, else a short name for the referring site. */
export function source(from: string, referrer: string, host: string): string {
  if (/^[a-z0-9-]{1,30}$/.test(from)) return from;
  if (!referrer) return "direct";
  if (referrer === host) return "this site";
  const name = ALIASES[referrer] ?? SITES.find((site) => referrer.split(".").includes(site));
  return name ?? (/^[a-z0-9.-]{1,80}$/.test(referrer) ? referrer : "other");
}

function parse(text: string): Counted | null {
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body !== "object" || body === null) return null;
    const { event, path, target, from, referrer } = body as Record<string, unknown>;
    if (typeof path !== "string" || typeof target !== "string" || typeof from !== "string" || typeof referrer !== "string") return null;
    const known = EVENTS.find((name) => name === event);
    return known ? { event: known, path, target, from, referrer } : null;
  } catch {
    return null;
  }
}

async function record(request: Request<unknown, IncomingRequestCfProperties>, env: Env, host: string): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (request.headers.get("Origin") !== new URL(request.url).origin) return new Response(null, { status: 403 });
  if (Number(request.headers.get("Content-Length") ?? Infinity) > 2048) return new Response(null, { status: 413 });
  const counted = parse(await request.text());
  if (!counted) return new Response(null, { status: 400 });

  const agent = request.headers.get("User-Agent") ?? "";
  if (agent && !BOTS.test(agent)) {
    // scripts/visits.ts reads these by position.
    env.VISITS.writeDataPoint({
      // Cloudflare keeps only a sample when one index gets many events at once, so visits are spread over a hundred.
      indexes: [String(Math.floor(Math.random() * 100))],
      blobs: [
        counted.event,
        PATHS.has(counted.path) ? counted.path : "other",
        TARGETS.includes(counted.target) ? counted.target : "",
        source(counted.from, counted.referrer, host),
        request.cf?.country ?? "",
        browser(agent),
        system(agent),
        device(agent),
      ],
    });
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
  async fetch(request, env) {
    const { pathname, hostname } = new URL(request.url);
    if (pathname === "/count") return record(request, env, hostname);
    if (pathname.endsWith(".mp4")) return film(request, env);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
