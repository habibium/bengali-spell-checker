import { join } from "node:path";
import type { Frame, Page } from "@playwright/test";
import { expect, highlighted, mirrored, Popup, popover, test, wordBox } from "./extension.ts";

const TYPO = "বাংলাদেস";
const FIX = "বাংলাদেশ";
const SENTENCE = `ঢাকা শহরে ${TYPO} নামের একটি ভুল বানান আছে।`;
const FIXED = SENTENCE.replace(TYPO, FIX);

async function shot(page: Page, name: string): Promise<void> {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, `${name}.png`) });
}

/** Click the underlined `word` drawn over `field`, or over any field, once it is there. */
async function clickMirrored(page: Page, word: string, field?: string): Promise<void> {
  let point: { x: number; y: number } | null = null;
  await expect
    .poll(async () => {
      const area = field ? await page.locator(field).boundingBox() : null;
      for (const mark of await mirrored(page).filter({ hasText: word }).all()) {
        const box = await mark.boundingBox();
        if (!box) continue;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (area && (x < area.x || x > area.x + area.width || y < area.y || y > area.y + area.height)) continue;
        point = { x, y };
        return true;
      }
      return false;
    }, { message: `${word} underlined in ${field ?? "any field"}` })
    .toBe(true);
  const { x, y } = point as unknown as { x: number; y: number };
  await page.mouse.click(x, y);
}

/** Underlines of `word` whose centre lies over `field`. */
async function marksOver(page: Page, word: string, field: string): Promise<number> {
  const area = await page.locator(field).boundingBox();
  if (!area) return 0;
  let count = 0;
  for (const mark of await mirrored(page).filter({ hasText: word }).all()) {
    const box = await mark.boundingBox();
    if (!box) continue;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    if (x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height) count++;
  }
  return count;
}

async function clickWord(page: Page, root: string, word: string, frame?: Frame): Promise<void> {
  const box = await wordBox(frame ?? page, root, word);
  let offsetX = 0;
  let offsetY = 0;
  if (frame) {
    const frameBox = await (await frame.frameElement()).boundingBox();
    if (!frameBox) throw new Error("no frame box");
    offsetX = frameBox.x;
    offsetY = frameBox.y;
  }
  await page.mouse.click(offsetX + box.x + box.width / 2, offsetY + box.y + box.height / 2);
}

async function choose(page: Page, suggestion: string, frame?: Frame): Promise<void> {
  const menu = (frame ?? page).locator("bnspell-popover [role=menu]");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: suggestion, exact: true }).click();
  await expect(menu).toBeHidden();
}

test("textarea: underline, replace through the editor, undo", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  const field = page.locator("#ta");
  await field.click();
  await page.keyboard.insertText(SENTENCE);
  await expect(mirrored(page).filter({ hasText: TYPO })).toHaveCount(1);
  await shot(page, "textarea-underline");

  await clickMirrored(page, TYPO);
  await expect(popover(page).getByRole("menuitem", { name: FIX, exact: true })).toBeVisible();
  await shot(page, "textarea-suggestions");
  await choose(page, FIX);
  await expect(field).toHaveValue(FIXED);
  await expect(field).toBeFocused();
  await expect(mirrored(page)).toHaveCount(0);

  await page.keyboard.press("Control+z");
  await expect(field).toHaveValue(SENTENCE);
  await expect(mirrored(page).filter({ hasText: TYPO })).toHaveCount(1);
});

test("textarea: underlines stay while the menu covers the middle of the field", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  const field = page.locator("#ta");
  await field.click();
  await page.keyboard.insertText(`${SENTENCE} জানুয়ারী`);
  const error = mirrored(page).filter({ hasText: TYPO });
  const variant = page.locator("bnspell-layer .mark.variant");
  await expect(error).toBeVisible();
  await expect(variant).toBeVisible();
  // Put the menu, which opens just under the word, over the centre of the field.
  await field.evaluate((element) => {
    element.style.width = "300px";
    element.style.height = "200px";
  });
  await page.waitForTimeout(500);
  await clickMirrored(page, TYPO);
  await expect(popover(page).getByRole("menuitem", { name: FIX, exact: true })).toBeVisible();
  const centre = () =>
    field.evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + height / 2)?.localName;
    });
  expect(await centre()).toBe("bnspell-popover");
  // Longer than two layout polls, which is when the underlines used to vanish.
  await page.waitForTimeout(1000);
  await expect(error).toBeVisible({ timeout: 100 });
  await expect(variant).toBeVisible({ timeout: 100 });

  // A page dialog over the field still hides them, even with the menu open on top.
  await page.evaluate(() => {
    const cover = document.createElement("div");
    cover.style.cssText = "position: fixed; inset: 0; background: white";
    document.body.append(cover);
  });
  await expect(error).toBeHidden();
  expect(await centre()).toBe("bnspell-popover");
});

test("text input: underline and right-click suggestions", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  const field = page.locator("#in");
  await field.click();
  await page.keyboard.insertText(SENTENCE);
  const mark = mirrored(page).filter({ hasText: TYPO });
  await expect(mark).toHaveCount(1);
  const box = await mark.boundingBox();
  if (!box) throw new Error("no box");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
  await choose(page, FIX);
  await expect(field).toHaveValue(FIXED);
  await page.keyboard.press("Control+z");
  await expect(field).toHaveValue(SENTENCE);
});

test("contenteditable: highlight, replace, undo", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  const field = page.locator("#ce");
  await field.click();
  await page.keyboard.insertText(SENTENCE);
  await expect.poll(() => highlighted(page)).toEqual([TYPO]);
  await shot(page, "contenteditable-underline");

  await clickWord(page, "#ce", TYPO);
  await shot(page, "contenteditable-suggestions");
  await choose(page, FIX);
  await expect(field).toHaveText(FIXED);
  await expect.poll(() => highlighted(page)).toEqual([]);

  await page.keyboard.press("Control+z");
  await expect(field).toHaveText(SENTENCE);
  await expect.poll(() => highlighted(page)).toEqual([TYPO]);
});

test("keyboard: Ctrl+. opens suggestions at the caret", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  await page.locator("#ce").click();
  await page.keyboard.insertText(`${TYPO} আছে`);
  await expect.poll(() => highlighted(page)).toEqual([TYPO]);
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Control+.");
  const first = popover(page).getByRole("menuitem").first();
  await expect(first).toBeFocused();
  await expect(first).toHaveText(FIX);
  await page.keyboard.press("Enter");
  await expect(page.locator("#ce")).toHaveText(`${FIX} আছে`);
});

test("Lexical: replacement reaches the editor state and its history", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/rich.html");
  await page.locator("#lexical").click();
  await page.keyboard.insertText(SENTENCE);
  await expect.poll(() => page.evaluate(() => window.lexicalText())).toBe(SENTENCE);
  await expect.poll(() => highlighted(page)).toContain(TYPO);
  await clickWord(page, "#lexical", TYPO);
  await choose(page, FIX);
  await expect.poll(() => page.evaluate(() => window.lexicalText())).toBe(FIXED);
  await expect(page.locator("#lexical")).toHaveText(FIXED);
  await page.keyboard.press("Control+z");
  await expect.poll(() => page.evaluate(() => window.lexicalText())).toBe(SENTENCE);
});

test("ProseMirror: replacement reaches the editor state and its history", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/rich.html");
  await page.locator("#prosemirror .ProseMirror").click();
  await page.keyboard.insertText(SENTENCE);
  await expect.poll(() => highlighted(page)).toContain(TYPO);
  await clickWord(page, "#prosemirror", TYPO);
  await choose(page, FIX);
  await expect.poll(() => page.evaluate(() => window.prosemirrorText())).toBe(FIXED);
  await page.keyboard.press("Control+z");
  await expect.poll(() => page.evaluate(() => window.prosemirrorText())).toBe(SENTENCE);
});

test("React: controlled textarea and input stay in sync", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/rich.html");
  for (const [field, state] of [
    ["#react-textarea", "#react-state"],
    ["#react-input", "#react-input-state"],
  ] as const) {
    await page.locator(field).click();
    await page.keyboard.insertText(SENTENCE);
    await expect(page.locator(state)).toHaveText(SENTENCE);
    await clickMirrored(page, TYPO, field);
    await choose(page, FIX);
    await expect(page.locator(state)).toHaveText(FIXED);
    await expect(page.locator(field)).toHaveValue(FIXED);
    await page.keyboard.press("Control+z");
    await expect(page.locator(state)).toHaveText(SENTENCE);
  }
  // A value set from script fires no input event; the stale underline must still go.
  await expect.poll(() => marksOver(page, TYPO, "#react-textarea")).toBe(1);
  await page.locator("#react-clear").click();
  await expect(page.locator("#react-textarea")).toHaveValue("");
  await expect.poll(() => marksOver(page, TYPO, "#react-textarea")).toBe(0);
  await expect.poll(() => marksOver(page, TYPO, "#react-input")).toBe(1);
});

test("shadow DOM and iframe editors", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/rich.html");
  await page.locator("#shadow-editor").click();
  await page.keyboard.insertText(SENTENCE);
  await expect.poll(() => highlighted(page)).toContain(TYPO);
  await clickWord(page, "#shadow-host >>> #shadow-editor", TYPO);
  await choose(page, FIX);
  await expect(page.locator("#shadow-editor")).toHaveText(FIXED);

  const frame = page.frame({ url: "about:blank" });
  if (!frame) throw new Error("no frame");
  await page.frameLocator("#frame").locator("body").click();
  await page.keyboard.insertText(SENTENCE);
  await expect.poll(() => highlighted(frame)).toContain(TYPO);
  await clickWord(page, "body", TYPO, frame);
  await choose(page, FIX, frame);
  await expect(frame.locator("body")).toHaveText(FIXED);
});

test("fields with spellcheck=false are left alone", async ({ context }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  await page.locator("#off").click();
  await page.keyboard.insertText(SENTENCE);
  await page.locator("#ta").click();
  await page.keyboard.insertText(`${TYPO} `);
  await expect(mirrored(page)).toHaveCount(1);
  await page.waitForTimeout(800);
  await expect(mirrored(page)).toHaveCount(1);
});

test("ignore and add to dictionary", async ({ context, background }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  await page.locator("#ta").click();
  await page.keyboard.insertText(SENTENCE);
  await page.locator("#ce").click();
  await page.keyboard.insertText(SENTENCE);
  await expect(mirrored(page)).toHaveCount(1);
  await expect.poll(() => highlighted(page)).toEqual([TYPO]);

  await clickMirrored(page, TYPO);
  await popover(page).getByRole("menuitem", { name: "এড়িয়ে যান" }).click();
  await expect(mirrored(page)).toHaveCount(0);
  await expect.poll(() => highlighted(page)).toEqual([]);

  // Ignoring lasts for this page only.
  await page.reload();
  await page.locator("#ce").click();
  await page.keyboard.insertText(SENTENCE);
  await expect.poll(() => highlighted(page)).toEqual([TYPO]);
  await clickWord(page, "#ce", TYPO);
  await popover(page).getByRole("menuitem", { name: "অভিধানে যোগ করুন" }).click();
  await expect.poll(() => highlighted(page)).toEqual([]);
  await expect
    .poll(() => background.evaluate(async () => (await chrome.storage.local.get("words")).words))
    .toEqual([TYPO]);

  // The engine now knows the word in every tab.
  const other = await context.newPage();
  await other.goto("/plain.html");
  await other.locator("#ta").click();
  await other.keyboard.insertText(`${SENTENCE} ব্যাবহার`);
  await expect(mirrored(other)).toHaveCount(1);
  await expect(mirrored(other)).toHaveText("ব্যাবহার");

  // Removing it from the options page brings the underline back.
  const options = await context.newPage();
  const id = new URL(background.url()).host;
  await options.goto(`chrome-extension://${id}/options.html`);
  await expect(options.getByText(TYPO)).toBeVisible();
  await shot(options, "options");
  await options.getByRole("button", { name: `${TYPO} মুছে ফেলুন` }).click();
  await expect(options.getByText(TYPO)).toHaveCount(0);
  await expect(mirrored(other).filter({ hasText: TYPO })).toHaveCount(1);
});

test("popup: mistake count, strict mode, per-site switch, language", async ({ context, background }) => {
  const page = await context.newPage();
  await page.goto("/plain.html");
  await page.locator("#ta").click();
  await page.keyboard.insertText(`${SENTENCE} জানুয়ারী মাসে ব্যাবহার করা হয়।`);
  // Strict mode is on by default, so জানুয়ারী, a common variant of the Bangla Academy জানুয়ারি, is flagged too.
  await expect(mirrored(page)).toHaveCount(3);
  await expect(page.locator("bnspell-layer .mark.variant")).toHaveText("জানুয়ারী");
  await page.bringToFront();

  const tabId = await background.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id);
  await expect.poll(() => background.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId)).toBe("৩");

  let popup = await Popup.open(background);
  await expect.poll(() => popup.text("#count")).toBe("এই পেজে ৩টি ভুল বানান");
  await expect.poll(() => popup.evaluate<boolean>(`document.getElementById("strict").checked`)).toBe(true);
  await expect.poll(() => popup.text("#site-name")).toBe("127.0.0.1");
  if (process.env.SHOTS_DIR) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(join(process.env.SHOTS_DIR, "popup.png"), await popup.screenshot());
  }

  await popup.evaluate(`document.getElementById("strict").click()`);
  await expect(mirrored(page)).toHaveCount(2);
  await expect(page.locator("bnspell-layer .mark.variant")).toHaveCount(0);
  await expect.poll(() => popup.text("#count")).toBe("এই পেজে ২টি ভুল বানান");
  await expect.poll(() => background.evaluate(async () => (await chrome.storage.local.get("strict")).strict)).toBe(false);

  await popup.evaluate(`document.querySelector("input[name=lang][value=en]").click()`);
  await expect.poll(() => popup.text("#count")).toBe("2 misspellings on this page");
  if (process.env.SHOTS_DIR) {
    const { writeFile } = await import("node:fs/promises");
    await writeFile(join(process.env.SHOTS_DIR, "popup-en.png"), await popup.screenshot());
  }

  await popup.evaluate(`document.getElementById("site").click()`);
  await expect(mirrored(page)).toHaveCount(0);
  await expect.poll(() => popup.text("#count")).toBe("Off on this site");
  popup.close();

  await page.locator("#ce").click();
  await page.keyboard.insertText(SENTENCE);
  await page.waitForTimeout(800);
  await expect.poll(() => highlighted(page)).toEqual([]);

  await page.bringToFront();
  popup = await Popup.open(background);
  await popup.evaluate(`document.getElementById("site").click()`);
  popup.close();
  await page.locator("#ce").click();
  await page.keyboard.insertText(" ");
  await expect.poll(() => highlighted(page)).toEqual([TYPO]);
});
