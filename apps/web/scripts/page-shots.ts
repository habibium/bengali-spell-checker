import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

// Full-page screenshots of every page in both languages, for review. Usage: page-shots.ts <base-url> <out-dir> [light|dark]
const [base = "http://127.0.0.1:4173", out = "screens", scheme = "light"] = process.argv.slice(2);
const slugs = ["", "editor/", "guide/", "vscode/", "cli/", "npm/", "rust/", "http-api/", "dictionary/", "missing-page/"];
const widths = [390, 1280];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
for (const width of widths) {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    deviceScaleFactor: width < 600 ? 2 : 1,
    colorScheme: scheme === "dark" ? "dark" : "light",
  });
  const page = await context.newPage();
  for (const lang of ["bn", "en"]) {
    for (const slug of slugs) {
      const path = `${lang === "bn" ? "/" : "/en/"}${slug}`;
      await page.goto(new URL(path, base).href, { waitUntil: "networkidle" });
      if (slug === "editor/") await page.locator(".cm-content").waitFor();
      await page.evaluate(async () => {
        for (const image of document.images) image.loading = "eager";
        await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
        await document.fonts.ready;
      });
      await page.waitForTimeout(slug === "" ? 1800 : 300);
      const name = `${lang}-${slug.replace(/\/$/, "") || "home"}-${width}${scheme === "dark" ? "-dark" : ""}.png`;
      await page.screenshot({ path: join(out, name), fullPage: slug !== "editor/" });
    }
  }
  await context.close();
}
await browser.close();
