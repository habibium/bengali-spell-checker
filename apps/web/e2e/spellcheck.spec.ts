import { expect, test, type Page } from "@playwright/test";

const conjuncts = "ক্ষ্ম স্ত্র ন্ত্র র\u200D\u09CDয\u09BEব জ্ঞ ৎ";

async function ready(page: Page) {
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.locator(".cm-content")).toBeVisible();
}

async function moveToStart(page: Page) {
  let pos = await caretOffset(page);
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("ArrowLeft");
    const next = await caretOffset(page);
    if (next === pos) return pos;
    pos = next;
  }
  return pos;
}

async function caretOffset(page: Page): Promise<number> {
  return page.evaluate(() => {
    const selection = document.getSelection();
    const anchor = selection?.anchorNode;
    if (!anchor || !selection) throw new Error("editor caret not found");
    const line = (anchor instanceof Element ? anchor : anchor.parentElement)?.closest(".cm-line");
    if (!line) throw new Error("editor line not found");
    const range = document.createRange();
    range.setStart(line, 0);
    range.setEnd(anchor, selection.anchorOffset);
    let offset = range.toString().length;
    let previous = line.previousElementSibling;
    while (previous) {
      if (previous.classList.contains("cm-line")) offset += (previous.textContent?.length ?? 0) + 1;
      previous = previous.previousElementSibling;
    }
    return offset;
  });
}

function suggestion(page: Page, name: string) {
  const menu = page.locator(".suggest-popover");
  return menu.getByRole("menuitem", { name, exact: true }).or(menu.getByRole("button", { name, exact: true }));
}

test.beforeEach(async ({ page }) => {
  await page.goto("/editor/");
  await ready(page);
});

test("underlines a misspelling, replaces it in one undo step, and ignores it", async ({ page }) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("ব্যাবহার");
  const mark = page.locator(".cm-lintRange-error", { hasText: /^ব্যাবহার$/ });
  await expect(mark).toBeVisible();
  await page.screenshot({ path: "test-results/underline.png" });
  await mark.click();
  const fix = suggestion(page, "ব্যবহার");
  await expect(fix).toBeVisible();
  await expect(page.locator(".suggest-popover")).toContainText("Tap the right spelling");
  await page.screenshot({ path: "test-results/suggestions.png" });
  await fix.click();
  await expect(page.locator(".cm-content")).toContainText("ব্যবহার");
  await expect(page.locator(".cm-lintRange-error")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".cm-content")).toContainText("ব্যাবহার");
  await expect(mark).toBeVisible();

  await page.keyboard.press("Control+.");
  await expect(suggestion(page, "ব্যবহার")).toBeVisible();
  await suggestion(page, "Ignore").click();
  await expect(page.locator(".cm-lintRange-error")).toHaveCount(0);
});

test("strict mode is on by default and turning it off is remembered", async ({ page }) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("ব্যাবহার ব্যাবহারিক");
  const toggle = page.getByRole("checkbox", { name: "Strict" }).or(page.getByRole("switch", { name: "Strict" }));
  await expect(toggle).toBeChecked();
  await expect(page.locator(".cm-spelling-variant", { hasText: "ব্যাবহারিক" })).toBeVisible();
  await expect(page.locator(".cm-lintRange-error", { hasText: /^ব্যাবহার$/ })).toBeVisible();
  await toggle.click();
  await expect(page.locator(".cm-spelling-variant")).toHaveCount(0);
  await expect(page.locator(".cm-lintRange-error", { hasText: /^ব্যাবহার$/ })).toBeVisible();

  await page.reload();
  await ready(page);
  await expect(toggle).not.toBeChecked();
  await expect(page.locator(".cm-lintRange-error", { hasText: /^ব্যাবহার$/ })).toBeVisible();
  await expect(page.locator(".cm-spelling-variant")).toHaveCount(0);
});

test("moves by grapheme cluster and keeps joiners", async ({ page }, testInfo) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText(conjuncts);
  await page.waitForTimeout(800);
  expect(await moveToStart(page)).toBe(0);
  const boundaries = await page.evaluate((sample) => {
    const segmenter = new Intl.Segmenter("bn", { granularity: "grapheme" });
    return [...segmenter.segment(sample)].map((part) => part.index);
  }, conjuncts);
  const heads = [await caretOffset(page)];
  for (let i = 0; i < boundaries.length; i += 1) {
    await page.keyboard.press("ArrowRight");
    heads.push(await caretOffset(page));
  }
  expect(heads).toEqual([...boundaries, conjuncts.length]);

  expect(await moveToStart(page)).toBe(0);
  await page.keyboard.press("ArrowRight");
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const alignment = await page.evaluate(() => {
    const caret = document.querySelector(".cm-cursor")?.getBoundingClientRect();
    const line = document.querySelector(".cm-line");
    if (!caret || !line) throw new Error("missing caret");
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const node = walker.nextNode();
    if (!node || node.textContent === null || node.textContent.length < "ক্ষ্ম".length) {
      throw new Error(line.innerHTML.slice(0, 300));
    }
    const cluster = document.createRange();
    cluster.setStart(node, 0);
    cluster.setEnd(node, "ক্ষ্ম".length);
    return Math.abs(caret.left - cluster.getBoundingClientRect().right);
  });
  expect(alignment).toBeLessThan(3);
  await testInfo.attach("caret-delta", { body: String(alignment), contentType: "text/plain" });

  expect(await moveToStart(page)).toBe(0);
  await page.keyboard.down("Shift");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.up("Shift");
  const selected = await page.evaluate(() => document.getSelection()?.toString() ?? "");
  expect(selected).toBe("ক্ষ্ম");

  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("র\u200D\u09CDয\u09BEব ক্ষ\u200C");
  const text = await page.locator(".cm-content").innerText();
  expect(text).toContain("\u200D");
  expect(text).toContain("\u200C");
  await page.keyboard.press("Home");
  expect(await caretOffset(page)).toBe(0);
  await page.keyboard.press("End");
  const end = await caretOffset(page);
  expect(end).toBeGreaterThan(0);
});

test("remembers a word added to the dictionary", async ({ page }) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("ব্যাবহার বাংলাদেস");
  const wrong = page.locator(".cm-lintRange-error", { hasText: /^ব্যাবহার$/ });
  await expect(wrong).toBeVisible();
  await wrong.click();
  await suggestion(page, "Add to dictionary").click();
  await expect(wrong).toHaveCount(0);
  const stored = await page.evaluate(() => localStorage.getItem("bnspell.user-dictionary"));
  expect(stored).toContain("ব্যাবহার");

  await page.reload();
  await ready(page);
  await expect(page.locator(".cm-content")).toHaveText("ব্যাবহার বাংলাদেস");
  await expect(page.locator(".cm-lintRange-error", { hasText: "বাংলাদেস" })).toBeVisible();
  await expect(page.locator(".cm-lintRange-error", { hasText: /^ব্যাবহার$/ })).toHaveCount(0);
});

test("fits a phone width", async ({ page }) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("আমি বাংলায় লিখছি এবং লাইনটি বড় হলেও পাতাটি পাশে সরে না। ".repeat(4));
  for (const width of [320, 360, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const scroller = await page.locator(".cm-scroller").evaluate((element) => element.clientHeight);
    expect(scroller).toBeGreaterThan(200);
    const wrapped = await page
      .locator(".cm-content")
      .evaluate((element) => element.scrollWidth <= element.clientWidth + 2);
    expect(wrapped).toBe(true);
  }
  await page.screenshot({ path: "test-results/phone.png" });
});

test("steps through misspellings and fixes them in order", async ({ page }) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("ব্যাবহার করার আগে বাংলাদেস দেখো।");
  await expect(page.locator(".cm-lintRange-error")).toHaveCount(2);
  await expect(page.locator(".statusbar")).toContainText("2 misspellings");

  await page.getByRole("button", { name: "Next misspelling" }).click();
  const first = suggestion(page, "ব্যবহার");
  await expect(first).toBeFocused();
  await first.press("Enter");

  const second = suggestion(page, "বাংলাদেশ");
  await expect(second).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cm-content")).toHaveText("ব্যবহার করার আগে বাংলাদেশ দেখো।");
  await expect(page.getByRole("status")).toContainText("No more misspellings");
  await expect(page.locator(".statusbar")).toContainText("No misspellings");
});

test("F8 and Shift+F8 move between misspellings", async ({ page }) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("ব্যাবহার করার আগে বাংলাদেস দেখো।");
  await expect(page.locator(".cm-lintRange-error")).toHaveCount(2);
  await page.keyboard.press("F8");
  await expect(page.locator(".suggest-popover").getByLabel("Suggestions for ব্যাবহার")).toBeVisible();
  await page.keyboard.press("F8");
  await expect(page.locator(".suggest-popover").getByLabel("Suggestions for বাংলাদেস")).toBeVisible();
  await page.keyboard.press("Shift+F8");
  await expect(page.locator(".suggest-popover").getByLabel("Suggestions for ব্যাবহার")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".suggest-popover")).toBeHidden();
  await expect(page.locator(".cm-content")).toBeFocused();
});

test("keeps the text between visits and can undo Clear", async ({ page }) => {
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("আমি বাংলায় লিখি।");
  await expect(page.locator(".statusbar")).toContainText("No misspellings");
  await page.reload();
  await ready(page);
  await expect(page.locator(".cm-content")).toHaveText("আমি বাংলায় লিখি।");

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator(".cm-content")).not.toContainText("আমি");
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".cm-content")).toHaveText("আমি বাংলায় লিখি।");
});

test("opens a text file and saves the text", async ({ page }) => {
  await page.locator("#open-file").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("\uFEFFবাংলাদেস আমার দেশ।", "utf8"),
  });
  await expect(page.locator(".cm-content")).toHaveText("বাংলাদেস আমার দেশ।");
  await expect(page.locator(".cm-lintRange-error", { hasText: "বাংলাদেস" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("notes.txt");
  const path = await file.path();
  const { readFile } = await import("node:fs/promises");
  expect(await readFile(path, "utf8")).toBe("বাংলাদেস আমার দেশ।");
});
