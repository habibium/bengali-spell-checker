import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { pages } from "./pages.ts";

/** One visit to one page, then no connection. */
async function visitOnce(page: Page, context: BrowserContext, path: string) {
  await page.goto(path);
  await page.evaluate(async () => {
    const { active } = await navigator.serviceWorker.ready;
    if (active?.state !== "activated") await new Promise((resolve) => active?.addEventListener("statechange", resolve, { once: true }));
  });
  await page.close();
  await context.setOffline(true);
}

test("after one visit to the home page, the editor checks spelling with no connection", async ({ page, context }) => {
  await visitOnce(page, context, "/bn/");
  const offline = await context.newPage();
  await offline.goto("/bn/editor/?from=app");
  await expect(offline.locator(".editor-shell")).toHaveAttribute("aria-busy", "false");
  await offline.locator(".cm-content").click();
  await offline.keyboard.insertText("বিসশবাসি");
  await offline.locator(".cm-lintRange-error").click();
  await expect(offline.locator(".suggest-popover")).toContainText("বিশ্ববাসী");
});

test("after one visit to the editor, every page opens complete with no connection", async ({ page, context }) => {
  await visitOnce(page, context, "/editor/");
  const offline = await context.newPage();
  const failed: string[] = [];
  offline.on("requestfailed", (request) => {
    const left = request.failure()?.errorText === "net::ERR_ABORTED";
    if (!left && !/\.(mp4|webp|jpg)|\/count$/.test(request.url())) failed.push(request.url());
  });
  for (const path of pages) {
    await offline.goto(path);
    await expect(offline.locator('link[rel="canonical"]'), path).toHaveAttribute("href", `https://bnspell.habibium.com${path}`);
    expect(await offline.evaluate(() => document.fonts.ready.then(() => getComputedStyle(document.body).margin)), path).toBe("0px");
  }
  await offline.goto("/guide");
  await expect(offline).toHaveURL(/\/guide\/$/);
  expect(failed).toEqual([]);
});

test("a file that fails to download is tried again", async ({ page, context }) => {
  let failures = 0;
  await context.route("**/bn_BD/bn_BD.names", (route) => (route.request().serviceWorker() && failures++ < 2 ? route.abort() : route.continue()));
  await visitOnce(page, context, "/bn/guide/");
  expect(failures).toBeGreaterThan(1);
  const offline = await context.newPage();
  await offline.goto("/bn/editor/");
  await expect(offline.locator(".editor-shell")).toHaveAttribute("aria-busy", "false");
});

test("pictures are saved too, and the films are not", async ({ page }) => {
  await page.goto("/guide/");
  await expect
    .poll(() => page.evaluate(async () => (await (await caches.open("site")).keys()).filter(({ url }) => /\.webp\?/.test(url)).length), { timeout: 30_000 })
    .toBeGreaterThan(40);
  const saved = await page.evaluate(async () => (await (await caches.open("site")).keys()).map(({ url }) => new URL(url).pathname));
  expect(saved.filter((path) => /\.mp4$|404|sitemap|^\/_/.test(path))).toEqual([]);
});

test("the saved copy is used only when the network does not answer", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const cache = await caches.open("site");
    const saved = (await cache.keys()).find(({ url }) => new URL(url).pathname === "/privacy/")!;
    await cache.put(saved, new Response("<h1>Saved copy</h1>", { headers: { "Content-Type": "text/html" } }));
  });
  await page.goto("/privacy/");
  await expect(page.locator("h1")).toHaveText("Privacy policy");
  await context.setOffline(true);
  await page.goto("/privacy/");
  await expect(page.locator("h1")).toHaveText("Saved copy");
});

test("the editor asks once to be installed and counts the installation", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/count")) sent.push(request.postData()!);
  });
  const offer = (outcome: string) =>
    page.evaluate((result) => {
      const event = new Event("beforeinstallprompt", { cancelable: true });
      dispatchEvent(Object.assign(event, { prompt: async () => ({ outcome: result }) }));
    }, outcome);
  const request = page.getByRole("region", { name: "Install as an app" });

  await page.goto("/editor/");
  await expect(page.locator(".editor-shell")).toHaveAttribute("aria-busy", "false");
  await expect(request).toHaveCount(0);
  await offer("accepted");
  await expect(request).toContainText("works without internet");
  await request.getByRole("button", { name: "Install" }).click();
  await page.evaluate(() => dispatchEvent(new Event("appinstalled")));
  await expect(request).toHaveCount(0);
  await expect.poll(() => sent.some((body) => body.includes('"target":"app"'))).toBe(true);

  await page.reload();
  await expect(page.locator(".editor-shell")).toHaveAttribute("aria-busy", "false");
  await offer("dismissed");
  await request.getByRole("button", { name: "Not now" }).click();
  await page.reload();
  await expect(page.locator(".editor-shell")).toHaveAttribute("aria-busy", "false");
  await offer("dismissed");
  await expect(page.getByRole("button", { name: "Install as an app" })).toBeVisible();
  await expect(request).toHaveCount(0);
});

test("an iPhone is told how to install it", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 },
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  await page.goto("/bn/editor/");
  await expect(page.locator(".install")).toContainText("Add to Home Screen");
  await page.getByRole("button", { name: "ঠিক আছে" }).click();
  await expect(page.locator(".install")).toHaveCount(0);
  await context.close();
});

test("each language has a manifest the browser accepts", async ({ page }) => {
  for (const [path, start] of [["/", "/editor/?from=app"], ["/bn/", "/bn/editor/?from=app"]] as const) {
    await page.goto(path);
    const session = await page.context().newCDPSession(page);
    const { errors, data } = await session.send("Page.getAppManifest");
    expect(errors).toEqual([]);
    const manifest = JSON.parse(data!);
    expect(manifest.start_url).toBe(start);
    for (const { src } of [...manifest.icons, ...manifest.screenshots]) {
      expect((await page.request.head(src)).status(), src).toBe(200);
    }
    const { installabilityErrors } = await session.send("Page.getInstallabilityErrors");
    // Playwright's contexts are incognito, which is the only thing Chrome may object to.
    expect(installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== "in-incognito")).toEqual([]);
  }
});
