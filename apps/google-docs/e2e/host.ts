import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test as base, type FrameLocator, type Page } from "@playwright/test";
import { AppsScript } from "../test/fake/apps-script.ts";
import type { FakeDocument } from "../test/fake/document.ts";

/**
 * Copied from a live HtmlService page on 2026-12-22. Google sends no Content-Security-Policy on the
 * frames that hold the add-on's HTML; only the page around them has one.
 */
const SANDBOX =
  "allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts " +
  "allow-top-navigation-by-user-activation allow-storage-access-by-user-activation";
const OUTER_CSP =
  "script-src 'report-sample' 'nonce-host' 'unsafe-inline' 'unsafe-eval' 'strict-dynamic' https: http:;object-src 'none';base-uri 'self'";
/** Stricter than Google: no network access of any kind, which also proves the text cannot leave. */
const FRAME_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; connect-src 'none'";

const OUTER = (frame: string) => `<!doctype html><html lang="en"><title>Docs stand-in</title>
<style>body{margin:0;background:#f8f9fa}iframe{border:0;width:300px;height:100vh;background:#fff}</style>
<iframe id="sandboxFrame" title="Sidebar" sandbox="${SANDBOX}" src="${frame}/userCodeAppPanel"></iframe>
<script nonce="host">
addEventListener("message", async ({ data, source, origin }) => {
  const reply = await fetch("/run", { method: "POST", body: JSON.stringify(data) }).then((r) => r.json());
  source.postMessage({ id: data.id, ...reply }, origin);
});
</script></html>`;

/** Like Google's own panel page: it writes the add-on's HTML into a second, same-origin frame. */
const PANEL = (outer: string) => `<!doctype html><style>body{margin:0}iframe{border:0;width:100%;height:100vh;display:block}</style>
<iframe id="userHtmlFrame" name="userHtmlFrame" title="Add-on" src="/blank"></iframe>
<script>
const pending = new Map();
let nextId = 0;
addEventListener("message", ({ data }) => {
  const { done, failed } = pending.get(data.id) ?? {};
  pending.delete(data.id);
  if (data.error) failed?.(Object.assign(new Error(data.error), { name: "ScriptError" }));
  else done?.(data.value);
});
const runner = (done, failed) => new Proxy({}, { get: (_, name) =>
  name === "withSuccessHandler" ? (next) => runner(next, failed) :
  name === "withFailureHandler" ? (next) => runner(done, next) :
  (...args) => { pending.set(nextId, { done, failed }); parent.postMessage({ id: nextId++, name, args }, ${JSON.stringify(outer)}); } });
const frame = document.getElementById("userHtmlFrame");
frame.onload = async () => {
  frame.onload = null;
  const inner = frame.contentWindow;
  inner.google = { script: { run: runner() } };
  const html = await new Promise((done, failed) => { runner(done, failed).sidebarHtml(); });
  inner.document.open();
  inner.document.write(html);
  inner.document.close();
};
</script>`;

export interface Host {
  script: AppsScript;
  frame: FrameLocator;
  /** Names of the server functions the sidebar called. */
  calls: string[];
  /** Runs before each call. Throw to make it fail, or await to hold it. */
  before: { hook?: (name: string) => unknown };
}

async function openSidebar(page: Page, document: FakeDocument, hook?: Host["before"]["hook"]): Promise<Host & { close(): void }> {
  const script = new AppsScript(document);
  script.run("showSidebar");
  const calls: string[] = [];
  const before: Host["before"] = { hook };
  let outerUrl = "";
  let frameUrl = "";

  const frameServer = await listen((path) => {
    if (path === "/userCodeAppPanel") return [PANEL(outerUrl), {}];
    return path === "/blank" ? ["<!doctype html>", { "content-security-policy": FRAME_CSP }] : null;
  });
  const outerServer = await listen(
    (path) => (path === "/" ? [OUTER(frameUrl), { "content-security-policy": OUTER_CSP }] : null),
    async (body) => {
      const { name, args } = JSON.parse(body) as { name: string; args: unknown[] };
      if (name === "sidebarHtml") return { value: script.sidebar?.html };
      calls.push(name);
      try {
        await before.hook?.(name);
        return { value: script.run(name, ...args) };
      } catch (error) {
        return { error: String(error) };
      }
    },
  );
  // Two hosts, so the frame is cross-origin the way googleusercontent.com is to docs.google.com.
  outerUrl = `http://localhost:${port(outerServer)}`;
  frameUrl = `http://127.0.0.1:${port(frameServer)}`;
  await page.goto(outerUrl);
  const close = () => {
    outerServer.close();
    frameServer.close();
  };
  return { script, calls, before, close, frame: page.frameLocator("#sandboxFrame").frameLocator("#userHtmlFrame") };
}

const port = (server: Server) => (server.address() as AddressInfo).port;

type Page_ = [html: string, headers: Record<string, string>] | null;

async function listen(get: (path: string) => Page_, post?: (body: string) => Promise<unknown>): Promise<Server> {
  const server = createServer((request, response) => {
    void (async () => {
      if (request.method === "POST" && post) {
        let body = "";
        for await (const chunk of request) body += String(chunk);
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(await post(body)));
        return;
      }
      const page = get(request.url ?? "/");
      if (!page) response.writeHead(404).end();
      else response.writeHead(200, { "content-type": "text/html; charset=utf-8", ...page[1] }).end(page[0]);
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return server;
}

export const test = base.extend<{ sidebar: (document: FakeDocument, hook?: Host["before"]["hook"]) => Promise<Host> }>({
  sidebar: async ({ page }, use) => {
    const open: { close(): void }[] = [];
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().includes("https://example.com/")) problems.push(message.text());
    });
    await use(async (document, hook) => {
      const host = await openSidebar(page, document, hook);
      open.push(host);
      return host;
    });
    for (const host of open) host.close();
    if (problems.length > 0) throw new Error(`The page reported errors:\n${problems.join("\n")}`);
  },
});
export { expect } from "@playwright/test";
