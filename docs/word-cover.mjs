// Renders docs/word-cover.html to the link preview, both film posters and the Facebook cover. Needs ImageMagick.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("@playwright/test");
const root = fileURLToPath(new URL("..", import.meta.url));
const covers = [
  ["og", "en", 1280, 640, "apps/web/public/og.jpg"],
  ["poster", "en", 1600, 900, "apps/web/public/launch-en.jpg"],
  ["poster", "bn", 1600, 900, "apps/web/public/launch-bn.jpg"],
  ["facebook", "bn", 1920, 1080, "docs/facebook-cover.jpg"],
];
const browser = await chromium.launch();
await Promise.all(
  covers.map(async ([size, lang, width, height, out], i) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`file://${root}docs/word-cover.html?size=${size}&lang=${lang}`);
    await page.waitForSelector("body.ready");
    const png = join(tmpdir(), `word-cover-${i}.png`);
    await page.screenshot({ path: png });
    execFileSync("magick", [png, "-quality", "88", join(root, out)]);
  }),
);
await browser.close();
