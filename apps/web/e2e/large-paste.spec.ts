import { expect, test } from "@playwright/test";

const EDITOR = process.env.EDITOR_PATH ?? "/editor/";
const TARGET_CHARS = 2_000_000;
const THROTTLE = 6;
const KEYS = 30;

declare global {
  interface Window {
    __latency: number[];
    __eventMax: Map<number, number>;
  }
}

test("typing stays responsive after pasting 2M characters at 6x CPU slowdown", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await page.goto(EDITOR);
  await expect(page.getByRole("progressbar")).toHaveCount(0, { timeout: 60_000 });
  const content = page.locator(".cm-content");
  await content.click();

  await page.evaluate(() => {
    window.__latency = [];
    window.__eventMax = new Map();
    // Time from the platform input timestamp to the task after the next frame, which includes queueing behind long tasks.
    addEventListener(
      "keydown",
      (event) => {
        const start = event.timeStamp;
        requestAnimationFrame(() => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => window.__latency.push(performance.now() - start);
          channel.port2.postMessage(0);
        });
      },
      true,
    );
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[]) {
        if (!entry.interactionId) continue;
        const max = window.__eventMax.get(entry.interactionId) ?? 0;
        window.__eventMax.set(entry.interactionId, Math.max(max, entry.duration));
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: false } as PerformanceObserverInit);
  });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });

  const { pasteMs, length } = await page.evaluate((target) => {
    const paragraph =
      "আমি বাংলায় লিখছি। ঢাকা শহরে বাংলাদেস নামের একটি ভুল বানান আছে, আর ব্যাবহার শব্দটিও ভুল। " +
      "নদীর ধারে ছোট একটি গ্রাম, সেখানে মানুষ ধান চাষ করে এবং সন্ধ্যায় গল্প করে। " +
      "শিক্ষার্থীরা বিদ্যালয়ে যায়, শিক্ষকেরা যত্ন করে পড়ান, আর লাইব্রেরিতে নতুন বই আসে।\n";
    const text = paragraph.repeat(Math.ceil(target / paragraph.length));
    const data = new DataTransfer();
    data.setData("text/plain", text);
    const editor = document.querySelector(".cm-content");
    if (!editor) throw new Error("editor not found");
    const start = performance.now();
    editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    return new Promise<{ pasteMs: number; length: number }>((resolve) =>
      requestAnimationFrame(() => setTimeout(() => resolve({ pasteMs: performance.now() - start, length: text.length }), 0)),
    );
  }, TARGET_CHARS);
  expect(length).toBeGreaterThanOrEqual(TARGET_CHARS);
  // Each pasted paragraph is a line, so a short scroll height would mean the paste did not land.
  expect(await page.locator(".cm-scroller").evaluate((element) => element.scrollHeight)).toBeGreaterThan(100_000);

  await page.evaluate(() => {
    window.__latency = [];
    window.__eventMax.clear();
  });
  for (let i = 0; i < KEYS; i += 1) {
    await page.keyboard.press("KeyA");
    await page.waitForTimeout(i % 10 === 9 ? 700 : 120);
  }
  await page.waitForTimeout(1000);
  const { latency, events } = await page.evaluate(() => ({
    latency: window.__latency,
    events: [...window.__eventMax.values()],
  }));
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  const sorted = [...latency].sort((a, b) => a - b);
  const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const report = {
    chars: length,
    throttle: THROTTLE,
    pasteMs: Math.round(pasteMs),
    keys: latency.length,
    p50: Math.round(pick(0.5)),
    p95: Math.round(pick(0.95)),
    max: Math.round(sorted[sorted.length - 1] ?? 0),
    eventTimingMax: Math.round(Math.max(0, ...events)),
  };
  console.log(`large-paste ${JSON.stringify(report)}`);
  await testInfo.attach("latency", { body: JSON.stringify({ report, latency }, null, 2), contentType: "application/json" });

  expect(latency.length).toBe(KEYS);
  expect(report.p95).toBeLessThan(100);
  expect(report.max).toBeLessThan(200);
});
