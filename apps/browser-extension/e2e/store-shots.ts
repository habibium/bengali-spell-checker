import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page, Worker } from "@playwright/test";
import { expect, highlighted, mirrored, Popup, popover, test, wordBox } from "./extension.ts";

// Store screenshots (1280x800), the 440x280 promo tile and the website picture.
// Run with `pnpm store:shots`; the files land in store/ and apps/web/src/assets/shots/.

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const storeDir = join(appRoot, "store");
const webShots = join(appRoot, "../web/src/assets/shots");
const captions = JSON.parse(await readFile(join(storeDir, "captions.json"), "utf8")) as Record<Lang, Record<Shot, Caption>>;

type Lang = "bn" | "en";
type Shot = "textarea" | "rich" | "popup" | "options" | "promo";
interface Caption {
  title: string;
  text: string;
}
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const TEXTAREA =
  "আমাদের গ্রামের স্কুলে এবার নতুন লাইব্রেরি খোলা হয়েছে। ছাত্রছাত্রিরা প্রতিদিন বিকেলে সেখানে বই পড়তে যায়। শিক্ষকরা বলেছেন, সামনের মাসে একটা বিতর্ক প্রতিযোগীতার আয়োজন করা হবে।";
const RICH = "আজ সন্ধ্যায় বন্ধুদের সাথে পুরনো ঢাকায় বিরিয়ানি খেতে গিয়েছিলাম। ভীড় ছিল অনেক, তবুও স্বাদ ছিল অসাধারন।";
const STRICT = "আগামী জানুয়ারী মাসে আমরা কক্সবাজার যাব। হোটেলের বুকিং এই সপ্তাহেই দিতে হবে, নাহলে ভাড়া বেড়ে যাবে। ছাত্রছাত্রিরা সবাই যাবে।";
const WORDS = ["নুসাইবা", "মেহজাবিন", "গুগলশিট"];

const PAGE_CSS = `
  body { margin: 32px 40px; max-width: 820px; background: #fff; }
  label, #in, #off, #ce, #ce-label { display: none !important; }
  textarea { height: 150px !important; font-size: 20px !important; }
`;

/** Full-size frame for the store: caption on the left, the browser capture on the right. */
function frame(caption: Caption, images: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { margin: 0; width: 1280px; height: 800px; display: grid; grid-template-columns: 380px 1fr; gap: 48px; align-items: center;
      padding: 0 56px; background: #ecfdf3; font-family: "Noto Sans Bengali", "Inter", sans-serif; color: #0f172a; }
    .icon { width: 56px; height: 56px; margin-bottom: 28px; }
    h1 { margin: 0 0 16px; font-size: 34px; line-height: 1.35; font-weight: 700; letter-spacing: -0.01em; }
    p { margin: 0; font-size: 20px; line-height: 1.6; color: #334155; }
    .window { position: relative; border-radius: 14px; background: #fff; border: 1px solid #cfd5dd;
      box-shadow: 0 24px 60px rgb(15 23 42 / 0.14); overflow: visible; }
    .bar { height: 36px; border-bottom: 1px solid #e5e7eb; display: flex; gap: 8px; align-items: center; padding: 0 14px;
      background: #f1f3f5; border-radius: 14px 14px 0 0; }
    .bar i { width: 11px; height: 11px; border-radius: 50%; background: #cfd5dd; display: block; }
    .capture { display: block; width: 100%; border-radius: 0 0 14px 14px; }
    .overlay { position: absolute; top: 44px; right: -24px; width: 300px; border-radius: 12px; border: 1px solid #cfd5dd;
      box-shadow: 0 18px 48px rgb(15 23 42 / 0.22); }
  </style></head><body>
    <div><img class="icon" src="${iconUrl}" alt=""><h1>${caption.title}</h1><p>${caption.text}</p></div>
    <div class="window"><div class="bar"><i></i><i></i><i></i></div>${images}</div>
  </body></html>`;
}

function promo(caption: Caption): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; width: 440px; height: 280px; display: flex; flex-direction: column; justify-content: center; gap: 14px;
      padding: 0 36px; box-sizing: border-box; background: #0b7a4b; color: #fff; font-family: "Noto Sans Bengali", "Inter", sans-serif; }
    .row { display: flex; align-items: center; gap: 14px; }
    img { width: 56px; height: 56px; border-radius: 12px; background: #fff; padding: 6px; box-sizing: border-box; }
    h1 { margin: 0; font-size: 30px; line-height: 1.3; font-weight: 700; }
    p { margin: 0; font-size: 18px; color: #d1fae5; }
    .sample { font-size: 22px; background: #fff; color: #0f172a; border-radius: 10px; padding: 6px 14px; align-self: flex-start; }
    .miss { text-decoration: underline wavy #c81e1e; text-decoration-thickness: 2px; text-underline-offset: 5px; }
  </style></head><body>
    <div class="row"><img src="${iconUrl}" alt=""><h1>${caption.title}</h1></div>
    <p>${caption.text}</p>
    <div class="sample">সময়ের <span class="miss">মুল্য</span> অনেক</div>
  </body></html>`;
}

let iconUrl = "";

function dataUrl(png: Buffer): string {
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function render(context: BrowserContext, html: string, size: { width: number; height: number }, path: string): Promise<void> {
  const page = await context.newPage();
  await page.setViewportSize(size);
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await mkdir(dirname(path), { recursive: true });
  await page.screenshot({ path });
  await page.close();
}

async function setLang(background: Worker, lang: Lang): Promise<void> {
  await background.evaluate((value) => chrome.storage.local.set({ lang: value, strict: false, words: [], disabled: [] }), lang);
}

async function openMenuOn(page: Page, word: string, fix: string): Promise<void> {
  const mark = mirrored(page).filter({ hasText: word });
  await expect(mark).toHaveCount(1);
  const box = await mark.boundingBox();
  if (!box) throw new Error(`${word} has no box`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(popover(page).getByRole("menuitem", { name: fix, exact: true })).toBeVisible();
}

/** The union of the boxes, padded and kept inside the viewport. */
function around(boxes: Box[], pad: number, viewport: { width: number; height: number }): Box {
  const left = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const top = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.min(viewport.width, Math.max(...boxes.map((b) => b.x + b.width)) + pad);
  const bottom = Math.min(viewport.height, Math.max(...boxes.map((b) => b.y + b.height)) + pad);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

test.describe.configure({ mode: "serial" });

for (const lang of ["bn", "en"] as const) {
  const t = captions[lang];
  const out = (name: string) => join(storeDir, "screenshots", lang, name);

  test(`${lang}: store screenshots`, async ({ context, background }) => {
    iconUrl = dataUrl(await readFile(join(appRoot, "public/icons/icon-128.png")));
    await setLang(background, lang);
    const viewport = { width: 900, height: 620 };

    // 1. Textarea with the suggestion menu open.
    const plain = await context.newPage();
    await plain.setViewportSize(viewport);
    await plain.goto("/plain.html");
    await plain.addStyleTag({ content: PAGE_CSS });
    await plain.locator("#ta").click();
    await plain.keyboard.insertText(TEXTAREA);
    await expect(mirrored(plain)).toHaveCount(2);
    await openMenuOn(plain, "প্রতিযোগীতার", "প্রতিযোগিতার");
    const textareaBox = await plain.locator("#ta").boundingBox();
    const menuBox = await popover(plain).boundingBox();
    if (!textareaBox || !menuBox) throw new Error("no boxes");
    const clip = around([textareaBox, menuBox], 28, viewport);
    const textareaShot = await plain.screenshot({ clip });
    await render(context, frame(t.textarea, `<img class="capture" src="${dataUrl(textareaShot)}" alt="">`), { width: 1280, height: 800 }, out("1-textarea.png"));
    await mkdir(join(webShots, lang), { recursive: true });
    await writeFile(join(webShots, lang, "extension-menu.png"), textareaShot);
    await plain.close();

    // 2. Lexical, the editor behind Facebook and WhatsApp Web.
    const rich = await context.newPage();
    await rich.setViewportSize(viewport);
    await rich.goto("/rich.html");
    await rich.addStyleTag({ content: `body > :not(#lexical) { display: none !important; } body { margin: 32px 40px; } #lexical { min-height: 160px !important; font-size: 20px; }` });
    await rich.locator("#lexical").click();
    await rich.keyboard.insertText(RICH);
    await expect.poll(() => highlighted(rich)).toEqual(["ভীড়", "অসাধারন"]);
    const word = await wordBox(rich, "#lexical", "অসাধারন");
    await rich.mouse.click(word.x + word.width / 2, word.y + word.height / 2);
    await expect(popover(rich).getByRole("menuitem", { name: "অসাধারণ", exact: true })).toBeVisible();
    const richBox = await rich.locator("#lexical").boundingBox();
    const richMenu = await popover(rich).boundingBox();
    if (!richBox || !richMenu) throw new Error("no boxes");
    const richShot = await rich.screenshot({ clip: around([richBox, richMenu], 28, viewport) });
    await render(context, frame(t.rich, `<img class="capture" src="${dataUrl(richShot)}" alt="">`), { width: 1280, height: 800 }, out("2-rich-editor.png"));
    await rich.close();

    // 3. Strict mode and the toolbar popup.
    await background.evaluate(() => chrome.storage.local.set({ strict: true }));
    const strict = await context.newPage();
    await strict.setViewportSize(viewport);
    await strict.goto("/plain.html");
    await strict.addStyleTag({ content: `${PAGE_CSS} textarea { width: 470px !important; height: 260px !important; }` });
    await strict.locator("#ta").click();
    await strict.keyboard.insertText(STRICT);
    await expect(strict.locator("bnspell-layer .mark.variant")).toHaveText("জানুয়ারী");
    await expect(mirrored(strict)).toHaveCount(2);
    await strict.bringToFront();
    const popup = await Popup.open(background);
    await expect.poll(() => popup.text("#count")).not.toBe("");
    // The fixture host is 127.0.0.1, which would read as a bug in a store picture.
    await popup.evaluate(`document.getElementById("site-name").hidden = true`);
    const popupShot = await popup.screenshot();
    popup.close();
    const strictShot = await strict.screenshot({ clip: { x: 0, y: 0, width: viewport.width, height: viewport.height } });
    await render(
      context,
      frame(
        t.popup,
        `<img class="capture" src="${dataUrl(strictShot)}" alt=""><img class="overlay" src="${dataUrl(popupShot)}" alt="">`,
      ),
      { width: 1280, height: 800 },
      out("3-popup-strict.png"),
    );
    await strict.close();

    // 4. The personal dictionary on the options page.
    await background.evaluate((words) => chrome.storage.local.set({ strict: false, words }), WORDS);
    const extensionId = new URL(background.url()).host;
    const options = await context.newPage();
    await options.setViewportSize(viewport);
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(options.getByText(WORDS[0] as string)).toBeVisible();
    const optionsShot = await options.screenshot();
    await render(context, frame(t.options, `<img class="capture" src="${dataUrl(optionsShot)}" alt="">`), { width: 1280, height: 800 }, out("4-dictionary.png"));
    await options.close();

    await render(context, promo(t.promo), { width: 440, height: 280 }, join(storeDir, "promo", `small-tile-440x280-${lang}.png`));
    await setLang(background, "bn");
  });
}
