import { connect, type Socket } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, firefox, test, type Browser } from "@playwright/test";

const ADDON = join(dirname(fileURLToPath(import.meta.url)), "../dist/firefox");
const RDP_PORT = 6123;
const TYPO = "বাংলাদেস";
const SENTENCE = `ঢাকা শহরে ${TYPO} নামের একটি ভুল বানান আছে।`;

/** Minimal Firefox Remote Debugging Protocol client: `length:json` frames over TCP. */
async function rdp(): Promise<{ send: (message: object) => Promise<Record<string, unknown>>; socket: Socket }> {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      return await new Promise((resolve, reject) => {
        const socket = connect(RDP_PORT, "127.0.0.1");
        const waiting: ((message: Record<string, unknown>) => void)[] = [];
        let buffer = "";
        socket.setEncoding("utf8");
        socket.on("error", reject);
        socket.on("data", (chunk: string) => {
          buffer += chunk;
          for (;;) {
            const colon = buffer.indexOf(":");
            const length = Number(buffer.slice(0, colon));
            if (colon < 0 || buffer.length < colon + 1 + length) break;
            const message = JSON.parse(buffer.slice(colon + 1, colon + 1 + length)) as Record<string, unknown>;
            buffer = buffer.slice(colon + 1 + length);
            waiting.shift()?.(message);
          }
        });
        const next = () => new Promise<Record<string, unknown>>((done) => waiting.push(done));
        const send = (message: object) => {
          const text = JSON.stringify(message);
          socket.write(`${Buffer.byteLength(text)}:${text}`);
          return next();
        };
        void next().then(() => resolve({ send, socket }));
      });
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error("Firefox debugger server did not start");
}

let browser: Browser;

test.beforeAll(async () => {
  browser = await firefox.launch({
    headless: !process.env.HEADED,
    args: ["-start-debugger-server", String(RDP_PORT)],
    firefoxUserPrefs: {
      "devtools.debugger.remote-enabled": true,
      "devtools.chrome.enabled": true,
      "devtools.debugger.prompt-connection": false,
    },
  });
  const { send, socket } = await rdp();
  const root = await send({ to: "root", type: "getRoot" });
  const installed = await send({ to: root.addonsActor, type: "installTemporaryAddon", addonPath: ADDON });
  socket.destroy();
  expect(installed.addon).toMatchObject({ id: "bengali-spell-checker@habibium.com" });
});

test.afterAll(async () => {
  await browser?.close();
});

test("Firefox: event-page engine, textarea mirror, contenteditable highlight, replace and undo", async () => {
  const page = await browser.newPage();
  await page.goto("/plain.html");
  await page.locator("#ce").click();
  await page.keyboard.insertText(SENTENCE);
  await expect
    .poll(() => page.evaluate(() => [...(CSS.highlights.get("bnspell-error") ?? [])].map(String)))
    .toEqual([TYPO]);

  const field = page.locator("#ta");
  await field.click();
  await page.keyboard.insertText(SENTENCE);
  const mark = page.locator("bnspell-layer .mark", { hasText: TYPO });
  await expect(mark).toBeVisible();
  const box = await mark.boundingBox();
  if (!box) throw new Error("no box");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator("bnspell-popover").getByRole("menuitem", { name: "বাংলাদেশ", exact: true }).click();
  await expect(field).toHaveValue(SENTENCE.replace(TYPO, "বাংলাদেশ"));
  await page.keyboard.press("Control+z");
  await expect(field).toHaveValue(SENTENCE);
});
