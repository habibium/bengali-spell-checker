import assert from "node:assert/strict";
import { test } from "node:test";
import worker, { browser, device, source, system } from "./worker.ts";

const SITE = "https://bnspell.habibium.com";
const PHONE = "Mozilla/5.0 (Linux; Android 15; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0.0;]";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15";
const visit = { event: "view", path: "/bn/", target: "", from: "", referrer: "l.facebook.com" };
const FILM = Uint8Array.from({ length: 1000 }, (_, index) => index % 251);

function setup() {
  const points: AnalyticsEngineDataPoint[] = [];
  const env = {
    VISITS: { writeDataPoint: (point: AnalyticsEngineDataPoint) => void points.push(point) },
    ASSETS: { fetch: async () => new Response(FILM, { headers: { ETag: '"film"', "Content-Type": "video/mp4" } }) },
  } as unknown as Env;
  const run = async (path: string, init: RequestInit) =>
    worker.fetch(new Request(SITE + path, init) as never, env, {} as ExecutionContext) as Promise<Response>;
  const send = (body: unknown, headers: Record<string, string> = {}) => {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return run("/count", {
      method: "POST",
      body: text,
      headers: { Origin: SITE, "User-Agent": PHONE, "Content-Length": String(text.length), ...headers },
    });
  };
  return { points, run, send };
}

test("a visit is stored without anything that identifies the visitor", async () => {
  const { points, send } = setup();
  assert.equal((await send(visit, { "CF-Connecting-IP": "203.0.113.9" })).status, 204);
  assert.deepEqual(points.map((point) => point.blobs), [["view", "/bn/", "", "facebook", "", "Facebook app", "Android", "phone"]]);
  assert.match(String(points[0]?.indexes), /^\d{1,2}$/);
});

test("unknown paths and install targets are not stored as sent", async () => {
  const { points, send } = setup();
  await send({ ...visit, event: "install", path: "/a private note/", target: "elsewhere" });
  await send({ ...visit, event: "install", target: "chrome" });
  assert.deepEqual(points.map((point) => point.blobs?.slice(0, 3)), [["install", "other", ""], ["install", "/bn/", "chrome"]]);
});

test("bots, other sites and malformed bodies are not counted", async () => {
  const { points, run, send } = setup();
  assert.equal((await send(visit, { "User-Agent": "Googlebot/2.1" })).status, 204);
  assert.equal((await send(visit, { Origin: "https://example.com" })).status, 403);
  assert.equal((await send("{")).status, 400);
  assert.equal((await send({ ...visit, event: "typed" })).status, 400);
  assert.equal((await send({ ...visit, from: "a".repeat(3000) })).status, 413);
  assert.equal((await run("/count", {})).status, 405);
  assert.deepEqual(points, []);
});

test("the source is the link's tag, then the referring site", () => {
  const host = "bnspell.habibium.com";
  assert.equal(source("fb-page", "l.facebook.com", host), "fb-page");
  assert.equal(source("<script>", "", host), "direct");
  assert.equal(source("", host, host), "this site");
  assert.equal(source("", "lm.facebook.com", host), "facebook");
  assert.equal(source("", "com.linkedin.android", host), "linkedin");
  assert.equal(source("", "t.co", host), "x");
  assert.equal(source("", "www.google.com.bd", host), "google");
  assert.equal(source("", "prothomalo.com", host), "prothomalo.com");
});

test("browser, system and device come from the user agent", () => {
  assert.deepEqual([browser(MAC), system(MAC), device(MAC)], ["Safari", "macOS", "computer"]);
  const edge = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
  assert.deepEqual([browser(edge), system(edge), device(edge)], ["Edge", "Windows", "computer"]);
});

test("the film is served in the parts a player asks for", async () => {
  const { run } = setup();
  const get = (range: string, extra = {}) => run("/launch-bn.mp4?v=1", { headers: { Range: range, ...extra } });
  for (const [range, from, to] of [["bytes=0-1", 0, 1], ["bytes=500-", 500, 999], ["bytes=-10", 990, 999], ["bytes=900-5000", 900, 999]] as const) {
    const response = await get(range);
    assert.equal(response.status, 206, range);
    assert.equal(response.headers.get("Content-Range"), `bytes ${from}-${to}/1000`);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), FILM.slice(from, to + 1));
  }
  assert.equal((await get("bytes=1000-")).status, 416);
  assert.equal((await get("bytes=0-1", { "If-Range": '"older"' })).status, 200);
  const whole = await run("/launch-bn.mp4", {});
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("Accept-Ranges"), "bytes");
});
