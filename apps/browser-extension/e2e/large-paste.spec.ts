import type { Page, Worker } from "@playwright/test";
import { expect, highlighted, mirrored, test } from "./extension.ts";

// Chrome's own editing slows past a few hundred thousand characters (about 0.7 s a key in a
// 2M-character textarea at this throttle, with no extension), so this size isolates our overhead.
const CHARS = Number(process.env.PASTE_CHARS ?? 300_000);
const THROTTLE = 6;
const KEYS = 30;
const ATTEMPTS = 3;

const PARAGRAPH =
  "আমি বাংলায় লিখছি। ঢাকা শহরে বাংলাদেস নামের একটি ভুল বানান আছে, আর ব্যাবহার শব্দটিও ভুল। " +
  "নদীর ধারে ছোট একটি গ্রাম, সেখানে মানুষ ধান চাষ করে এবং সন্ধ্যায় গল্প করে। " +
  "শিক্ষার্থীরা বিদ্যালয়ে যায়, শিক্ষকেরা যত্ন করে পড়ান, আর লাইব্রেরিতে নতুন বই আসে।\n";

declare global {
  interface Window {
    __latency: number[];
  }
}

interface Report {
  p50: number;
  p95: number;
  max: number;
}

async function setSiteEnabled(background: Worker, enabled: boolean): Promise<void> {
  await background.evaluate((on) => chrome.storage.local.set({ disabled: on ? [] : ["127.0.0.1"] }), enabled);
}

async function measure(page: Page, selector: string): Promise<Report> {
  await page.goto("/large.html");
  const field = page.locator(selector);
  await field.click();
  const text = PARAGRAPH.repeat(Math.ceil(CHARS / PARAGRAPH.length));
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press("Control+V");
  await expect
    .poll(() => field.evaluate((element) => ((element as HTMLTextAreaElement).value ?? element.textContent ?? "").length), { timeout: 60_000 })
    .toBeGreaterThanOrEqual(CHARS * 0.99);

  await page.evaluate(() => {
    window.__latency = [];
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
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  for (let i = 0; i < KEYS; i += 1) {
    await page.keyboard.press("KeyA");
    await page.waitForTimeout(i % 10 === 9 ? 700 : 120);
  }
  await page.waitForTimeout(1000);
  const latency = await page.evaluate(() => window.__latency);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.detach();
  expect(latency.length).toBe(KEYS);
  const sorted = [...latency].sort((a, b) => a - b);
  const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  return { p50: Math.round(pick(0.5)), p95: Math.round(pick(0.95)), max: Math.round(sorted[sorted.length - 1] ?? 0) };
}

function lowest(reports: Report[]): Report {
  const min = (key: keyof Report) => Math.min(...reports.map((report) => report[key]));
  return { p50: min("p50"), p95: min("p95"), max: min("max") };
}

for (const [name, selector] of [
  ["textarea", "#ta"],
  ["contenteditable", "#ce"],
] as const) {
  test(`${name}: typing after a ${CHARS / 1000}k-character paste stays as fast as without the extension`, async ({ context, background }, testInfo) => {
    test.setTimeout(300_000);
    const page = await context.newPage();

    const baselines: Report[] = [];
    const checks: Report[] = [];
    const attempt = async () => {
      await setSiteEnabled(background, false);
      baselines.push(await measure(page, selector));
      await setSiteEnabled(background, true);
      checks.push(await measure(page, selector));
    };
    await attempt();
    if (name === "textarea") await expect(mirrored(page).first()).toBeVisible();
    else await expect.poll(() => highlighted(page).then((words) => words.length)).toBeGreaterThan(0);

    // The rest of the text is checked in the background; the badge count keeps growing.
    const tabId = await background.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.id);
    const counted = () =>
      background.evaluate(async (id) => {
        const key = `count:${id}`;
        const counts = ((await chrome.storage.session.get(key))[key] ?? {}) as Record<string, number>;
        return Object.values(counts).reduce((sum, value) => sum + value, 0);
      }, tabId);
    const paragraphs = Math.ceil(CHARS / PARAGRAPH.length);
    await expect.poll(counted, { timeout: 120_000 }).toBe(paragraphs * 2);

    // Runner noise only adds latency, so the lowest of each side is the fairest comparison.
    // Re-measuring the baseline too means a retry can tighten the limit but never loosen it.
    const compare = () => {
      const baseline = lowest(baselines);
      const checked = lowest(checks);
      return { baseline, checked, limit: { p95: Math.max(100, baseline.p95 * 1.5), max: Math.max(200, baseline.max * 1.5) } };
    };
    let result = compare();
    while ((result.checked.p95 >= result.limit.p95 || result.checked.max >= result.limit.max) && checks.length < ATTEMPTS) {
      await attempt();
      result = compare();
    }

    const report = { chars: CHARS, throttle: THROTTLE, ...result, attempts: { baselines, checks } };
    console.log(`large-paste ${name} ${JSON.stringify(report)}`);
    await testInfo.attach("latency", { body: JSON.stringify(report, null, 2), contentType: "application/json" });
    expect(result.checked.p95).toBeLessThan(result.limit.p95);
    expect(result.checked.max).toBeLessThan(result.limit.max);
  });
}
