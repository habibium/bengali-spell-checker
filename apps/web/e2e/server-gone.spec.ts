import { spawn } from "node:child_process";
import { expect, test } from "@playwright/test";
import { pages } from "./pages.ts";

const PORT = { chromium: 4311, firefox: 4312, webkit: 4313 };

// Playwright's offline switch does not reach Firefox's service workers, so this stops a real server.
test("after one visit to the home page, everything opens with the server gone", async ({ browser, browserName }) => {
  const port = PORT[browserName];
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.execPath,
    ["node_modules/wrangler/bin/wrangler.js", "dev", "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(port + 100)],
    { detached: true, stdio: "ignore" },
  );
  const stop = () => {
    if (!server.killed) process.kill(-server.pid!, "SIGKILL");
    server.kill();
  };
  const answers = () => fetch(origin).then((response) => response.ok, () => false);

  try {
    await expect.poll(answers).toBe(true);
    const context = await browser.newContext({ baseURL: origin });
    const online = await context.newPage();
    await online.goto("/bn/");
    await expect
      .poll(() => online.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 60_000 })
      .toBe("activated");
    await online.close();
    stop();
    await expect.poll(answers).toBe(false);

    const page = await context.newPage();
    await page.goto("/bn/editor/");
    await expect(page.locator(".editor-shell")).toHaveAttribute("aria-busy", "false");
    await page.locator(".cm-content").click();
    await page.keyboard.insertText("বিসশবাসি");
    await page.locator(".cm-lintRange-error").click();
    await expect(page.locator(".suggest-popover")).toContainText("বিশ্ববাসী");
    for (const path of pages) {
      await page.goto(path);
      await expect(page.locator('link[rel="canonical"]'), path).toHaveAttribute("href", `https://bnspell.habibium.com${path}`);
    }
    await context.close();
  } finally {
    stop();
  }
});
