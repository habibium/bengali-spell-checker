import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, type Locator } from "@playwright/test";

// VS Code guide pictures, taken in code-server (VS Code 1.149, extensions from Open VSX).
// Start it on a folder holding notes.md, then run this script:
//   docker run -d --name bnspell-vscode -p 127.0.0.1:3300:8080 -v "$PWD/notes:/home/coder/notes" \
//     codercom/code-server:4.149.0 --auth none --bind-addr 0.0.0.0:8080 /home/coder/notes
// with these user settings: security.workspace.trust.enabled false, chat.disableAIFeatures true.
//   node --experimental-strip-types scripts/vscode-shots.ts http://127.0.0.1:3300
const base = process.argv[2] ?? "http://127.0.0.1:3300";
const dir = fileURLToPath(new URL("../src/assets/shots/any/", import.meta.url));
const step = process.env.STEP ?? "all";

async function mark(target: Locator) {
  await target.evaluate((element: HTMLElement) => {
    element.style.outline = "3px solid #f5b800";
    element.style.outlineOffset = "2px";
  });
}

await mkdir(dir, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 600 }, deviceScaleFactor: 2, colorScheme: "light" });
const shot = (name: string, clip?: { x: number; y: number; width: number; height: number }) =>
  page.screenshot({ path: `${dir}${name}.png`, clip });
const sidebar = { x: 0, y: 0, width: 600, height: 600 };
const command = async (name: string) => {
  await page.keyboard.press("F1");
  await page.keyboard.type(name);
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
};

try {
  await page.goto(`${base}/?folder=/home/coder/notes`);
  await page.locator(".monaco-workbench").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  await command("View: Close All Editors");
  await command("View: Close Secondary Side Bar");
  await page.mouse.move(600, 400);
  await page.waitForTimeout(800);

  const extensions = page.locator(".activitybar .action-item").filter({ has: page.locator('[aria-label^="Extensions"]') });
  await mark(extensions);
  await shot("vscode-extensions", sidebar);
  await extensions.evaluate((element: HTMLElement) => (element.style.outline = ""));

  await extensions.click();
  const search = page.locator(".extensions-viewlet .monaco-editor textarea, .extensions-viewlet .inputarea").first();
  await search.waitFor();
  await page.keyboard.type("Bengali Spell Checker");
  const item = page.locator(".extensions-viewlet .monaco-list-row").filter({ hasText: "habibium" }).first();
  await item.waitFor({ timeout: 60_000 });
  const install = item.getByRole("button", { name: /^Install/ }).first();
  await install.waitFor();
  await page.mouse.move(700, 450);
  await page.waitForTimeout(1500);
  await mark(install);
  await shot("vscode-install", sidebar);

  await install.click();
  const trust = page.getByRole("button", { name: /Trust Publisher/ });
  await trust.waitFor({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await mark(trust);
  await shot("vscode-trust", { x: 260, y: 150, width: 480, height: 300 });
  await trust.click();
  await item.getByRole("button", { name: /^Install/ }).waitFor({ state: "detached", timeout: 120_000 });
  await page.waitForTimeout(2000);
  await command("View: Close All Editors");
  await command("View: Show Explorer");
  await page.locator(".explorer-viewlet .monaco-list-row").filter({ hasText: "notes.md" }).click();
  await page.locator(".squiggly-info, .squiggly-error, .squiggly-warning").first().waitFor({ timeout: 60_000 });
  await command("View: Close Secondary Side Bar");
  await page.mouse.move(600, 560);
  await page.waitForTimeout(1500);
  await shot("vscode-underline");

  await page.locator(".view-lines .view-line").filter({ hasText: "কম্পিউটার" }).first().getByText("ব্যাবহার").click();
  await page.keyboard.press("Control+.");
  await page.getByText("Quick Fix").waitFor({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await shot("vscode-fix", { x: 300, y: 60, width: 700, height: 290 });
} catch (error) {
  await page.screenshot({ path: `${dir}debug-${step}.png` });
  throw error;
} finally {
  await browser.close();
}
