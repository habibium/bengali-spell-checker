import { unwrap, type EngineRequest, type Flag, type OffscreenRequest, type Reply } from "../shared/protocol.ts";

const OFFSCREEN_URL = chrome.runtime.getURL("offscreen.html");

let offscreenReady = false;
let creating: Promise<void> | null = null;

async function offscreenExists(): Promise<boolean> {
  const existing = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [OFFSCREEN_URL],
  });
  return existing.length > 0;
}

async function ensureOffscreen(): Promise<void> {
  if (offscreenReady) return;
  if (!(await offscreenExists())) {
    creating ??= chrome.offscreen
      .createDocument({
        url: OFFSCREEN_URL,
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification: "Runs the offline Bengali spell checking engine in a worker.",
      })
      .finally(() => {
        creating = null;
      });
    await creating;
  }
  offscreenReady = true;
}

async function toOffscreen<T>(message: OffscreenRequest): Promise<T> {
  await ensureOffscreen();
  try {
    return unwrap(await chrome.runtime.sendMessage<OffscreenRequest, Reply<T>>(message));
  } catch (error) {
    // The document can be gone (crash, browser policy); recreate it once.
    if (!String(error).includes("Receiving end does not exist")) throw error;
    offscreenReady = false;
    await ensureOffscreen();
    return unwrap(await chrome.runtime.sendMessage<OffscreenRequest, Reply<T>>(message));
  }
}

/** Chrome and Edge: service workers cannot start a Worker, so the engine lives in an offscreen document. */
export function engine(request: EngineRequest): Promise<Flag[] | string[]> {
  return toOffscreen({ target: "offscreen", type: "engine", request });
}

export async function pushWords(words: string[]): Promise<void> {
  if (await offscreenExists()) await toOffscreen({ target: "offscreen", type: "words", words });
}
