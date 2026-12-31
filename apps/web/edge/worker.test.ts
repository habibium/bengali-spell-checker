import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import worker from "./worker.ts";

const SITE = "https://bnspell.habibium.com";
const PHONE = "Mozilla/5.0 (Linux; Android 15; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0.0;]";
const visit = {
  event: "view",
  path: "/bn/",
  target: "",
  from: "",
  referrer: "l.facebook.com",
  title: "বাংলা স্পেল চেকার",
  screen: "360x800",
  language: "bn-BD",
};
const FILM = Uint8Array.from({ length: 1000 }, (_, index) => index % 251);

function setup(website = "site-id") {
  const sent: { agent: string | null; payload: Record<string, unknown> }[] = [];
  mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://stats.habibium.com/api/send");
    const { type, payload } = JSON.parse(init.body as string);
    assert.equal(type, "event");
    sent.push({ agent: new Headers(init.headers).get("User-Agent"), payload });
    return new Response();
  });
  const env = {
    UMAMI_WEBSITE: website,
    ASSETS: { fetch: async () => new Response(FILM, { headers: { ETag: '"film"', "Content-Type": "video/mp4" } }) },
  } as unknown as Env;
  const run = async (path: string, init: RequestInit) =>
    worker.fetch(new Request(SITE + path, init) as never, env, { waitUntil() {} } as unknown as ExecutionContext) as Promise<Response>;
  const send = (body: unknown, headers: Record<string, string> = {}) => {
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return run("/count", {
      method: "POST",
      body: text,
      headers: { Origin: SITE, "User-Agent": PHONE, "Content-Length": String(text.length), ...headers },
    });
  };
  return { sent, run, send };
}

afterEach(() => mock.restoreAll());

test("a visit is passed on with what the privacy page lists and nothing else", async () => {
  const { sent, send } = setup();
  assert.equal((await send({ ...visit, typed: "গোপন লেখা" }, { "CF-Connecting-IP": "203.0.113.9", Cookie: "a=b" })).status, 204);
  assert.deepEqual(sent, [
    {
      agent: PHONE,
      payload: {
        website: "site-id",
        hostname: "bnspell.habibium.com",
        url: "/bn/",
        title: visit.title,
        screen: "360x800",
        language: "bn-BD",
        referrer: "https://l.facebook.com/",
        ip: "203.0.113.9",
      },
    },
  ]);
});

test("a link's tag becomes the source, and the site is not its own referrer", async () => {
  const { sent, send } = setup();
  await send({ ...visit, from: "fb-page", referrer: "bnspell.habibium.com" });
  await send({ ...visit, from: "<script>", referrer: "" });
  assert.deepEqual(sent.map(({ payload }) => [payload.url, payload.referrer]), [["/bn/?utm_source=fb-page", undefined], ["/bn/", undefined]]);
});

test("unknown paths and install targets are not passed on as sent", async () => {
  const { sent, send } = setup();
  await send({ ...visit, event: "install", path: "/a private note/", target: "elsewhere" });
  await send({ ...visit, event: "install", target: "chrome" });
  assert.deepEqual(sent.map(({ payload }) => [payload.name, payload.url, payload.data]), [["install", "/other", undefined], ["install", "/bn/", { target: "chrome" }]]);
});

test("bots, other sites, malformed bodies and previews are not counted", async () => {
  const { sent, run, send } = setup();
  assert.equal((await send(visit, { "User-Agent": "Googlebot/2.1" })).status, 204);
  assert.equal((await send(visit, { Origin: "https://example.com" })).status, 403);
  assert.equal((await send("{")).status, 400);
  assert.equal((await send("null")).status, 400);
  assert.equal((await send({ ...visit, event: "typed" })).status, 400);
  assert.equal((await send({ ...visit, title: 1 })).status, 400);
  assert.equal((await send({ ...visit, from: "a".repeat(3000) })).status, 413);
  assert.equal((await run("/count", {})).status, 405);
  assert.deepEqual(sent, []);
  mock.restoreAll();

  const preview = setup("");
  assert.equal((await preview.send(visit)).status, 204);
  assert.deepEqual(preview.sent, []);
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
