import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, type Locator, type Page } from "@playwright/test";

// Regenerates the editor guide pictures in src/assets/shots/{bn,en}/ from a running build.
// Usage: pnpm build && pnpm preview, then pnpm screenshots [base-url]
const base = process.argv[2] ?? "http://127.0.0.1:4321";
const outDir = (lang: string) => fileURLToPath(new URL(`../src/assets/shots/${lang}/`, import.meta.url));
const sample =
  "আমি প্রতিদিন কম্পিউটার ব্যাবহার করি। ছুটির দিনে বাংলাদেস ঘুরে দেখার ইচ্ছা আছে।\nনদীর ধারে ছোট একটি গ্রাম, সেখানে মানুষ ধান চাষ করে।";

async function mark(target: Locator) {
  await target.evaluate((element) => {
    element.style.outline = "4px solid #f5b800";
    element.style.outlineOffset = "3px";
  });
}

async function unmark(target: Locator) {
  await target.evaluate((element) => {
    element.style.outline = "";
    element.style.outlineOffset = "";
  });
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

const browser = await chromium.launch();
for (const lang of ["bn", "en"] as const) {
  const dir = outDir(lang);
  await mkdir(dir, { recursive: true });
  const prefix = lang === "bn" ? "/" : "/en/";
  const context = await browser.newContext({
    viewport: { width: 390, height: 640 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    reducedMotion: "reduce",
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const shot = (name: string, clip?: { x: number; y: number; width: number; height: number }) =>
    page.screenshot({ path: `${dir}${name}.png`, clip });

  await page.goto(new URL(prefix, base).href);
  await settle(page);
  const cta = page.locator(".header-cta");
  await mark(cta);
  await shot("open", { x: 0, y: 0, width: 390, height: 360 });

  await page.goto(new URL(`${prefix}editor/`, base).href);
  await page.locator(".cm-content").waitFor();
  await page.getByRole("progressbar").waitFor({ state: "detached", timeout: 60_000 });
  await page.locator(".empty-title").waitFor();
  await settle(page);
  await shot("empty");

  await page.locator(".cm-content").click();
  await page.keyboard.insertText(sample);
  await page.locator(".cm-lintRange-error", { hasText: /^বাংলাদেস$/ }).waitFor();
  await page.getByText(lang === "bn" ? "২টি ভুল বানান" : "2 misspellings", { exact: true }).waitFor();
  await page.locator(".cm-content").blur();
  await settle(page);
  await shot("underlined");

  await page.locator(".cm-lintRange-error", { hasText: /^ব্যাবহার$/ }).click();
  // Ignore and Add are in the menu before suggestions resolve.
  const fix = page.locator(".suggest-popover button", { hasText: /^ব্যবহার$/ });
  await fix.waitFor();
  await settle(page);
  await mark(fix);
  await shot("suggestions");
  await page.keyboard.press("Escape");
  await page.locator(".suggest-popover").waitFor({ state: "hidden" });

  const next = page.locator(".nav:not(.nav-prev)");
  await mark(next);
  await settle(page);
  await shot("next", { x: 0, y: 430, width: 390, height: 210 });
  await unmark(next);

  await page.locator(".cm-content").blur();
  const tools = page.locator(".actions");
  await mark(tools);
  await settle(page);
  await shot("toolbar", { x: 0, y: 0, width: 390, height: 300 });
  await context.close();
}
await browser.close();
