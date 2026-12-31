/** Takes the screenshots browsers show when they offer to install the app: node scripts/app-shots.ts http://127.0.0.1:4321 */
import { join } from "node:path";
import { chromium } from "@playwright/test";

const origin = process.argv[2] ?? "http://127.0.0.1:4321";
const text = "জানুয়ারী মাসে আমরা সবাই মিলে কক্সবাজার গিয়েছিলাম। সমুদ্রের পাড়ে কাটানো মুহুর্তগুলো কখনো ভুলব না। ফেরার পথে বন্ধুরা আবার বেড়াতে যাওয়ার পরিকল্পনা করে ফেলল।";
const sizes = {
  phone: { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 },
  computer: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
};

const browser = await chromium.launch();
for (const [lang, path] of [["en", "/editor/"], ["bn", "/bn/editor/"]] as const) {
  for (const [name, size] of Object.entries(sizes)) {
    const page = await browser.newPage(size);
    await page.goto(origin + path);
    await page.locator('.editor-shell[aria-busy="false"]').waitFor();
    await page.locator(".cm-content").click();
    await page.keyboard.insertText(text);
    await page.locator(".cm-lintRange-error").last().click();
    await page.locator(".suggest-popover button").first().waitFor();
    await page.waitForTimeout(300);
    const file = join(import.meta.dirname, `../public/app-${lang}-${name}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 88 });
    await page.close();
  }
}
await browser.close();
