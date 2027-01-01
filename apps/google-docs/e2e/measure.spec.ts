import { readFileSync } from "node:fs";
import { FakeDocument, li, p, table, type Node } from "../test/fake/document.ts";
import { expect, test } from "./host.ts";

const PAGES = 50;
const WORDS_PER_PAGE = 350;
const PARAGRAPH = 70;

/** Common words in a fixed pseudo-random order, with one word in fifty misspelled. */
function longDocument(): FakeDocument {
  const frequencies = readFileSync(new URL("../../../packages/bengali-spell-checker/dictionary/bn_BD.freq", import.meta.url), "utf8");
  const common = frequencies.split("\n", 4000).map((line) => line.split("\t")[0]);
  let seed = 7;
  const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  const word = () => {
    const base = common[Math.min(random(common.length), random(common.length))];
    return random(50) === 0 ? base + "্খঞ"[random(3)] + "ঙ" : base;
  };
  const text = (length: number) => `${Array.from({ length }, word).join(" ")}।`;
  const body: Node[] = [p("আমাদের বাংলাদেস সুন্দর।")];
  for (let words = 0; words < PAGES * WORDS_PER_PAGE; words += PARAGRAPH) {
    const kind = body.length % 10;
    if (kind === 4) body.push(table([text(14), text(14)], [text(14), text(14)], [text(7), text(7)]));
    else if (kind === 7) body.push(...Array.from({ length: 5 }, () => li(text(PARAGRAPH / 5))));
    else body.push(p({ text: text(PARAGRAPH / 2), BOLD: true }, text(PARAGRAPH / 2)));
  }
  return new FakeDocument({ body });
}

test("checks 50 pages", async ({ sidebar, page }) => {
  const document = longDocument();
  const opened = performance.now();
  const { frame, script } = await sidebar(document);
  const heading = frame.getByRole("heading", { level: 1 });
  /** Time until the summary shows a finished count that differs from the one before. */
  const timed = async (action: () => Promise<unknown>) => {
    const last = await heading.textContent({ timeout: 200 }).catch(() => "");
    const from = performance.now();
    await action();
    await expect(async () => {
      const now = await heading.textContent({ timeout: 1000 });
      expect(now).toMatch(/ভুল বানান$/);
      expect(now).not.toBe(last);
    }).toPass({ intervals: [10], timeout: 30_000 });
    return Math.round(performance.now() - from);
  };
  const reopen = async () => {
    await page.goto("about:blank");
    return timed(() => page.goBack());
  };

  await expect(heading).toHaveText(/ভুল বানান$/);
  const firstOpen = Math.round(performance.now() - opened);
  const summary = await heading.textContent();
  const cachedOpen = await reopen();

  const before = document.world.calls;
  const payload = JSON.stringify(script.run("readTab", "t.0")).length;
  const readCalls = document.world.calls - before;

  const strictOff = await timed(async () => {
    await frame.locator("summary").click();
    await frame.getByRole("switch").click();
  });

  const suggestFrom = performance.now();
  await frame.locator(".issue").first().click();
  await expect(frame.locator(".action")).toBeVisible();
  const openWord = Math.round(performance.now() - suggestFrom);
  const replaceOne = await timed(() => frame.locator(".action").click());
  const replaceCalls = document.world.calls - before - readCalls;

  const words = document.text.split(/\s+/).length;
  console.log(JSON.stringify({ words, summary, firstOpen, cachedOpen, readCalls, payload, strictOff, openWord, replaceOne, replaceCalls }));
  expect(cachedOpen).toBeLessThan(15_000);
});
