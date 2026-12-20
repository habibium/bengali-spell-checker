import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext, CDPSession, Page, Worker } from "@playwright/test";
import { expect, highlighted, mirrored, Popup, popover, test, wordBox } from "./extension.ts";
import { ICON, POPUP, renderVideo, REST, VIEW, type Card, type Item, type Recording } from "./video-stage.ts";

// Promo videos for the store listings and YouTube. Run with `pnpm store:video`; the MP4s and
// poster frames land in dist/video/. Scenes are screencast from the real extension, then composited.

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(appRoot, "dist/video");
const rawRoot = join(outDir, "raw");

type Lang = "bn" | "en";
interface Script {
  intro: Card;
  offline: Card;
  outro: Card;
  typing: string;
  fix: string;
  strict: string;
  rich: string;
  popup: string;
}
const scripts = JSON.parse(await readFile(join(appRoot, "store/video.json"), "utf8")) as Record<Lang, Script>;

const POST = "ছোট বোনের পরিক্ষা শেষ, ওর মুখে উজ্বল হাসি দেখে মনটা ভরে গেল।";
const STRICT = "সামনের সরকারী ছুটিতে সবাই মিলে গ্রামে যাব।";
const MESSAGE = "আজ রাস্তায় অনেক ভীড়, ফিরতে দেরি হবে।";
const PREFILLED = "আগামী জানুয়ারী মাসে আমরা কক্সবাজার যাব। ছাত্রছাত্রিরা সবাই যাবে, হোটেলের বুকিং এই সপ্তাহেই দিতে হবে।";

/** Deterministic jitter, so every run types at the same pace. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const INTRO = 4000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Screencasts one page and logs cursor, clicks and camera moves on the same clock. */
class Recorder {
  readonly rec: Recording;
  private readonly writes: Promise<void>[] = [];
  private readonly t0 = Date.now();
  private count = 0;
  private stopped = false;
  private readonly rand = random(7);

  private constructor(
    private readonly page: Page,
    private readonly cdp: CDPSession,
    private readonly dir: string,
    rec: Omit<Recording, "duration" | "frames" | "cursor" | "shown" | "clicks" | "camera" | "popup">,
    private pos: { x: number; y: number },
    shown: boolean,
  ) {
    this.rec = { ...rec, duration: 0, frames: [], cursor: [{ t: 0, ...pos }], shown: [{ t: 0, on: shown }], clicks: [], camera: [], popup: [] };
  }

  static async start(
    page: Page,
    cdp: CDPSession,
    lang: Lang,
    info: { name: string; page: string; caption: string },
    pos: { x: number; y: number },
    shown = false,
  ): Promise<Recorder> {
    const dir = join(rawRoot, lang, info.name);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const recorder = new Recorder(page, cdp, `${lang}/${info.name}`, info, pos, shown);
    cdp.on("Page.screencastFrame", recorder.onFrame);
    await cdp.send("Page.startScreencast", { format: "png", maxWidth: VIEW.width * 2, maxHeight: VIEW.height * 2 });
    return recorder;
  }

  private readonly onFrame = ({ data, metadata, sessionId }: { data: string; metadata: { timestamp?: number }; sessionId: number }) => {
    void this.cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    if (this.stopped) return;
    const file = `${this.dir}/${String(this.count++).padStart(5, "0")}.png`;
    const t = Math.max(0, (metadata.timestamp ?? Date.now() / 1000) * 1000 - this.t0);
    this.rec.frames.push({ t, file });
    this.writes.push(writeFile(join(rawRoot, file), Buffer.from(data, "base64")));
  };

  now(): number {
    return Date.now() - this.t0;
  }

  async wait(ms: number): Promise<void> {
    await sleep(ms);
  }

  show(on: boolean): void {
    this.rec.shown.push({ t: this.now(), on });
  }

  camera(s: number, x: number, y: number, dur = 1000): void {
    this.rec.camera.push({ t: this.now(), dur, s, x, y });
  }

  /** Zooms so the boxes fill most of the view, up to `max`. */
  fit(boxes: Box[], max = 1.3, dur = 900): void {
    const left = Math.min(...boxes.map((b) => b.x));
    const top = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.width));
    const bottom = Math.max(...boxes.map((b) => b.y + b.height));
    const s = Math.max(1, Math.min(max, (0.88 * 890) / (1.5 * (bottom - top)), (0.9 * 1920) / (1.5 * (right - left))));
    this.camera(s, (left + right) / 2, (top + bottom) / 2, dur);
  }

  /** Eased cursor glide. `real` also moves the page's mouse, so hover styles show. */
  async moveTo(x: number, y: number, ms = 700, real = true): Promise<void> {
    const from = this.pos;
    const start = this.now();
    for (;;) {
      const p = Math.min(1, (this.now() - start) / ms);
      const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
      this.pos = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
      this.rec.cursor.push({ t: this.now(), ...this.pos });
      if (real) await this.page.mouse.move(this.pos.x, this.pos.y);
      if (p >= 1) break;
      await sleep(16);
    }
  }

  async click(real = true): Promise<void> {
    this.rec.clicks.push(this.now());
    if (!real) return;
    await this.page.mouse.down();
    await sleep(70);
    await this.page.mouse.up();
  }

  /** Types one code point at a time, as a Bengali keyboard sends them, pausing after `pauseAfter` words so the check runs. */
  async type(text: string, pauseAfter: string[] = []): Promise<void> {
    const chars = [...text];
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i] as string;
      await this.page.keyboard.type(ch);
      const typed = chars.slice(0, i + 1).join("");
      let delay = 55 + this.rand() * 55;
      if (ch === " ") delay = 100 + this.rand() * 50;
      if (ch === "," || ch === "।") delay = 220;
      if (ch === " " && pauseAfter.some((word) => typed.endsWith(`${word} `))) delay = 750;
      await sleep(delay);
    }
  }

  popup(file: string | null, t = this.now()): void {
    this.rec.popup.push({ t, file });
  }

  async stop(): Promise<Recording> {
    this.rec.duration = this.now();
    this.stopped = true;
    await this.cdp.send("Page.stopScreencast");
    this.cdp.off("Page.screencastFrame", this.onFrame);
    await Promise.all(this.writes);
    return this.rec;
  }
}

/** PSNR in dB between a 2x capture scaled down and a 1x capture. */
function psnr(hi: string, lo: string): number {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-i", hi, "-i", lo, "-lavfi", "[0][1]scale2ref=flags=area[a][b];[a][b]psnr", "-f", "null", "-"], { encoding: "utf8" });
  const match = /average:([\d.]+|inf)/.exec(result.stderr);
  return match ? (match[1] === "inf" ? Infinity : Number(match[1])) : 0;
}

/** A 2x popup capture. Chrome sometimes paints part of a scaled popup capture from stale tiles, so check it against a 1x one. */
async function crispPopup(popup: Popup, r: Recorder): Promise<{ shot: Buffer; t: number }> {
  const hi = join(rawRoot, "check-hi.png");
  const lo = join(rawRoot, "check-lo.png");
  for (let attempt = 0; attempt < 8; attempt++) {
    const t = r.now();
    const shot = await popup.screenshot(2);
    await writeFile(hi, shot);
    await writeFile(lo, await popup.screenshot());
    const score = psnr(hi, lo);
    if (score > 24) return { shot, t };
    console.log(`popup capture ${attempt}: ${score.toFixed(1)} dB, retrying`);
    await sleep(300);
  }
  throw new Error("No clean popup capture");
}

/** A page at 200% browser zoom: CSS stays VIEW-sized while the screencast gets twice the pixels. */
async function zoomedPage(context: BrowserContext, background: Worker, url: string): Promise<{ page: Page; cdp: CDPSession }> {
  const page = await context.newPage();
  await page.setViewportSize({ width: VIEW.width * 2, height: VIEW.height * 2 });
  await page.goto(url);
  await page.bringToFront();
  await background.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id !== undefined) await chrome.tabs.setZoom(tab.id, 2);
  });
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(VIEW.width);
  await page.evaluate(() => document.fonts.ready);
  return { page, cdp: await context.newCDPSession(page) };
}

function lastPos(r: Recorder): { x: number; y: number } {
  const { x, y } = r.rec.cursor.at(-1) as { x: number; y: number };
  return { x, y };
}

function center(box: Box | null): { x: number; y: number } {
  if (!box) throw new Error("no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Clicks an underlined textarea word, then the suggestion. */
/** Clicks the underlined word in `box`, frames the menu, then picks `fix`. */
async function pick(r: Recorder, page: Page, box: Box, fix: string, home: Box): Promise<void> {
  const at = center(box);
  await r.moveTo(at.x, at.y + 2, 650);
  await r.wait(120);
  await r.click();
  const item = popover(page).getByRole("menuitem", { name: fix, exact: true });
  await expect(item).toBeVisible();
  r.fit([box, (await popover(page).boundingBox()) as Box, home], 1.3, 700);
  await r.wait(650);
  const target = center(await item.boundingBox());
  await r.moveTo(target.x, target.y, 500);
  await r.wait(400);
  await r.click();
}

async function fixMirrored(r: Recorder, page: Page, word: string, fix: string, home: Box): Promise<void> {
  const mark = mirrored(page).filter({ hasText: word });
  await expect(mark).toHaveCount(1);
  await pick(r, page, (await mark.boundingBox()) as Box, fix, home);
  await expect(mark).toHaveCount(0);
  r.fit([home], 1.3, 700);
}

test.describe.configure({ mode: "serial" });

for (const lang of ["bn", "en"] as const) {
  const t = scripts[lang];

  test(`${lang}: promo video`, async ({ context, background }) => {
    test.setTimeout(600_000);
    await background.evaluate((value) => chrome.storage.local.set({ lang: value, strict: true, words: [], disabled: [] }), lang);
    const scenes: Recording[] = [];
    const composer = `/composer.html?lang=${lang}`;

    // 1-3. Typing, fixing, strict mode, all in one post composer.
    const { page, cdp } = await zoomedPage(context, background, composer);
    const textarea = page.locator("#ta");
    // Warm the engine so the first underline is not late.
    await textarea.click();
    await page.keyboard.insertText("পরিক্ষা");
    await expect(mirrored(page)).toHaveCount(1);
    await textarea.fill("");
    await page.locator("body").click({ position: { x: 900, y: 560 } });
    await expect(mirrored(page)).toHaveCount(0);

    const home = (await textarea.boundingBox()) as Box;
    let r = await Recorder.start(page, cdp, lang, { name: "typing", page: "composer", caption: t.typing }, { x: 800, y: 470 }, true);
    await r.wait(400);
    await r.moveTo(home.x + 200, home.y + 60, 700);
    await r.click();
    r.fit([home], 1.3, 1200);
    await r.wait(200);
    r.show(false);
    await r.wait(300);
    await r.type(POST, ["পরিক্ষা,", "উজ্বল"]);
    await expect(mirrored(page)).toHaveCount(2);
    await r.wait(900);
    scenes.push(await r.stop());

    r = await Recorder.start(page, cdp, lang, { name: "fix", page: "composer", caption: t.fix }, lastPos(r));
    r.show(true);
    await fixMirrored(r, page, "পরিক্ষা", "পরীক্ষা", home);
    await r.wait(300);
    await fixMirrored(r, page, "উজ্বল", "উজ্জ্বল", home);
    await r.wait(700);
    scenes.push(await r.stop());

    r = await Recorder.start(page, cdp, lang, { name: "strict", page: "composer", caption: t.strict }, lastPos(r), true);
    r.show(false);
    await page.keyboard.press("Control+End");
    await r.wait(200);
    await page.keyboard.press("Enter");
    await r.type(STRICT, ["সরকারী"]);
    await expect(page.locator("bnspell-layer .mark.variant")).toHaveText("সরকারী");
    await r.wait(500);
    r.show(true);
    await fixMirrored(r, page, "সরকারী", "সরকারি", home);
    await r.wait(900);
    scenes.push(await r.stop());
    await page.close();

    // 4. Lexical, the editor behind Facebook and WhatsApp Web.
    const rich = await zoomedPage(context, background, "/rich.html");
    const heading = lang === "bn" ? "নতুন বার্তা" : "New message";
    await rich.page.addStyleTag({
      content: `body > :not(#lexical) { display: none !important; }
        body { margin: 0; padding: 70px 0 0; max-width: none; background: #eef1f4; font-family: "Noto Sans Bengali", "Inter", sans-serif; }
        body::before { content: "${heading}"; display: block; width: 640px; margin: 0 auto 14px; font: 600 19px "Noto Sans Bengali", "Inter", sans-serif; color: #334155; }
        #lexical { width: 640px; margin: 0 auto !important; min-height: 150px !important; padding: 18px 22px !important; font-size: 20px; line-height: 1.75;
          background: #fff; border: 1px solid #dde2e8 !important; border-radius: 16px !important; outline: none; }`,
    });
    const editor = (await rich.page.locator("#lexical").boundingBox()) as Box;
    r = await Recorder.start(rich.page, rich.cdp, lang, { name: "rich", page: "rich", caption: t.rich }, { x: editor.x + 480, y: editor.y + 230 }, true);
    r.fit([editor], 1.3, 900);
    await r.wait(400);
    await r.moveTo(editor.x + 180, editor.y + 50, 650);
    await r.click();
    await r.wait(150);
    r.show(false);
    await r.wait(250);
    await r.type(MESSAGE, ["ভীড়,"]);
    await expect.poll(() => highlighted(rich.page)).toEqual(["ভীড়"]);
    await r.wait(400);
    r.show(true);
    await pick(r, rich.page, await wordBox(rich.page, "#lexical", "ভীড়"), "ভিড়", editor);
    await expect.poll(() => highlighted(rich.page)).toEqual([]);
    r.fit([editor], 1.3, 700);
    await r.wait(900);
    scenes.push(await r.stop());
    await rich.page.close();

    // 5. The toolbar popup over a page with one red and one orange word.
    const last = await zoomedPage(context, background, composer);
    await last.page.locator("#ta").click();
    await last.page.keyboard.insertText(PREFILLED);
    await expect(mirrored(last.page)).toHaveCount(2);
    r = await Recorder.start(last.page, last.cdp, lang, { name: "popup", page: "composer-2", caption: t.popup }, { x: 760, y: 420 }, true);
    r.camera(REST.s, REST.x, REST.y, 700);
    await r.wait(300);
    await r.moveTo(ICON.x, ICON.y, 750, false);
    await r.wait(100);
    await r.click(false);
    const popup = await Popup.open(background);
    // The switches animate into place once the settings load.
    await expect.poll(() => popup.evaluate<boolean>(`document.getElementById("strict").checked && document.getElementById("site").checked`)).toBe(true);
    await expect.poll(() => popup.text("#count")).not.toBe("");
    // The fixture host is 127.0.0.1, which would read as a bug. Hiding it without reflow keeps the popup from resizing.
    await popup.evaluate(`document.getElementById("site-name").style.visibility = "hidden"`);
    await sleep(250);
    let shots = 0;
    const snap = async () => {
      const file = `${lang}/popup/popup-${shots++}.png`;
      const { shot, t } = await crispPopup(popup, r);
      await writeFile(join(rawRoot, file), shot);
      r.popup(file, t);
    };
    await snap();
    await r.wait(1400);
    const switchAt = async (id: string) => {
      const box = await popup.evaluate<Box>(
        `(() => { const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
      );
      const at = center(box);
      return { x: POPUP.x + at.x, y: POPUP.y + at.y };
    };
    const toggle = async (id: string, settle: () => Promise<void>) => {
      const at = await switchAt(id);
      await r.moveTo(at.x, at.y, 550, false);
      await r.wait(120);
      await r.click(false);
      await popup.evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
      await sleep(250);
      await snap();
      await settle();
      await sleep(300);
      await snap();
    };
    await toggle("site", () => expect(mirrored(last.page)).toHaveCount(0));
    await r.wait(1000);
    await toggle("site", () => expect(mirrored(last.page)).toHaveCount(2));
    await r.wait(700);
    await toggle("strict", () => expect(mirrored(last.page)).toHaveCount(1));
    await r.wait(1300);
    popup.close();
    scenes.push(await r.stop());
    await last.page.close();

    const [typing, fix, strict, richScene, popupScene] = scenes as [Recording, Recording, Recording, Recording, Recording];
    const items: Item[] = [
      { card: "intro", ms: INTRO },
      { scene: typing },
      { scene: fix },
      { scene: strict },
      { scene: richScene },
      { scene: popupScene },
      { card: "offline", ms: 4000 },
      { card: "outro", ms: 4500 },
    ];
    await writeFile(join(rawRoot, lang, "timeline.json"), JSON.stringify(items, null, 1));
    // The poster shows the suggestion menu open on the first word, just before the pick.
    const posterAt = INTRO + typing.duration + (fix.clicks[1] as number) - 40;
    const { duration } = await renderVideo({
      items,
      cards: { intro: t.intro, offline: t.offline, outro: t.outro },
      rawDir: rawRoot,
      out: join(outDir, `promo-${lang}.mp4`),
      poster: { out: join(outDir, `poster-${lang}.png`), at: posterAt, title: t.intro.title },
    });
    console.log(`${lang}: ${(duration / 1000).toFixed(1)} s`);
    await background.evaluate(() => chrome.storage.local.set({ lang: "bn", strict: true, disabled: [] }));
  });
}
