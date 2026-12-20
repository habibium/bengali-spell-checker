import { test as base, chromium, expect, type BrowserContext, type Frame, type Locator, type Page, type Worker } from "@playwright/test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const EXTENSION = join(dirname(fileURLToPath(import.meta.url)), "../dist/chrome");
/** The action popup is not a Playwright page, so tests reach it over the DevTools HTTP endpoint. */
const DEBUG_PORT = 9333;

interface Fixtures {
  context: BrowserContext;
  background: Worker;
}

export const test = base.extend<Fixtures>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: !process.env.HEADED,
      viewport: { width: 1000, height: 900 },
      permissions: ["clipboard-read", "clipboard-write"],
      args: [
        `--disable-extensions-except=${EXTENSION}`,
        `--load-extension=${EXTENSION}`,
        `--remote-debugging-port=${DEBUG_PORT}`,
      ],
    });
    await use(context);
    await context.close();
  },
  background: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent("serviceworker");
    await use(worker);
  },
});

export { expect };

type Scope = Page | Frame;

/** Viewport box of the first occurrence of `word` in the page's text, including open shadow roots. */
export async function wordBox(scope: Scope, root: string, word: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await scope.evaluate(
    ({ root, word }) => {
      const [hostSelector, innerSelector] = root.split(" >>> ");
      let element = document.querySelector(hostSelector as string) as Element | null;
      if (innerSelector) element = element?.shadowRoot?.querySelector(innerSelector) ?? null;
      if (!element) return null;
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const index = (node as Text).data.indexOf(word);
        if (index < 0) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const rect = range.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }
      return null;
    },
    { root, word },
  );
  if (!box) throw new Error(`${word} not found in ${root}`);
  return box;
}

/** Words currently drawn as Custom Highlights in this document. */
export function highlighted(scope: Scope): Promise<string[]> {
  return scope.evaluate(() => {
    const highlight = CSS.highlights.get("bnspell-error");
    return highlight ? [...highlight].map((range) => (range as Range).toString()) : [];
  });
}

/** Words underlined on a textarea or input mirror. */
export function mirrored(page: Page): Locator {
  return page.locator("bnspell-layer .mark");
}

export function popover(page: Page): Locator {
  return page.locator("bnspell-popover [role=menu]");
}

/** The toolbar popup, opened for real through `chrome.action.openPopup()` and driven over DevTools. */
export class Popup {
  private seq = 0;
  private readonly waiting = new Map<number, (value: { result?: unknown; error?: { message: string } }) => void>();

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: unknown; error?: { message: string } };
      if (message.id !== undefined) this.waiting.get(message.id)?.(message);
    });
  }

  static async open(background: Worker): Promise<Popup> {
    await background.evaluate(() => chrome.action.openPopup());
    for (let attempt = 0; attempt < 50; attempt++) {
      const targets = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()) as { url: string; webSocketDebuggerUrl: string }[];
      const target = targets.find((info) => info.url.endsWith("/popup.html"));
      if (target) {
        const socket = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          socket.addEventListener("open", resolve, { once: true });
          socket.addEventListener("error", reject, { once: true });
        });
        return new Popup(socket);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("The popup did not open");
  }

  private send(method: string, params: object = {}): Promise<unknown> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, (message) => {
        this.waiting.delete(id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T>(expression: string): Promise<T> {
    const result = (await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })) as {
      result: { value: T };
      exceptionDetails?: { text: string };
    };
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }

  async text(selector: string): Promise<string> {
    return this.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`);
  }

  /** `scale` renders at that device pixel ratio, for crisp captures. */
  async screenshot(scale = 1): Promise<Buffer> {
    const clip =
      scale === 1 ? undefined : { x: 0, y: 0, scale, ...(await this.evaluate<object>(`({ width: innerWidth, height: innerHeight })`)) };
    const { data } = (await this.send("Page.captureScreenshot", { format: "png", clip })) as { data: string };
    return Buffer.from(data, "base64");
  }

  close(): void {
    this.socket.close();
  }
}
