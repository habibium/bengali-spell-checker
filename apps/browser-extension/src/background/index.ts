import { STRINGS } from "../shared/i18n.ts";
import { respond, type BackgroundRequest, type OffscreenRequest, type Reply, type WordsRequest } from "../shared/protocol.ts";
import { addWord, changedSettings, readSettings, writeSettings, type Lang } from "../shared/settings.ts";
import { engine, pushWords } from "./route.ts";

// Pages re-check as soon as the dictionary changes; their requests must not overtake the new word list.
let wordsSynced: Promise<void> = Promise.resolve();

type FrameCounts = Record<string, number>;
const countKey = (tabId: number) => `count:${tabId}`;
let countChain: Promise<void> = Promise.resolve();
let badgeLang: Lang | null = null;

function total(counts: FrameCounts | undefined): number | null {
  if (!counts) return null;
  return Object.values(counts).reduce((sum, value) => sum + value, 0);
}

async function lang(): Promise<Lang> {
  badgeLang ??= (await readSettings()).lang;
  return badgeLang;
}

async function paintBadge(tabId: number, count: number | null): Promise<void> {
  const strings = STRINGS[await lang()];
  const text = !count ? "" : count > 99 ? `${strings.number(99)}+` : strings.number(count);
  await chrome.action.setBadgeText({ tabId, text }).catch(() => undefined);
}

function recordCount(tabId: number, frameId: number, count: number, reset: boolean): Promise<void> {
  countChain = countChain
    .catch(() => undefined)
    .then(async () => {
      const key = countKey(tabId);
      const stored = (await chrome.storage.session.get(key))[key] as FrameCounts | undefined;
      // A top frame that starts over means a new page, so other frames' counts are stale.
      const counts: FrameCounts = reset && frameId === 0 ? {} : { ...stored };
      counts[String(frameId)] = count;
      await chrome.storage.session.set({ [key]: counts });
      await paintBadge(tabId, total(counts));
    });
  return countChain;
}

async function tabCount(tabId: number): Promise<number | null> {
  const key = countKey(tabId);
  return total((await chrome.storage.session.get(key))[key] as FrameCounts | undefined);
}

async function storeWord(word: string): Promise<void> {
  const { words } = await readSettings();
  const next = addWord(words, word);
  if (next !== words) await writeSettings({ words: next });
}

chrome.runtime.onMessage.addListener(
  (message: BackgroundRequest | WordsRequest | OffscreenRequest, sender, sendResponse: (reply: Reply<unknown>) => void) => {
    if ("target" in message) {
      if (message.target !== "background") return false;
      return respond(async () => (await readSettings()).words, sendResponse);
    }
    switch (message.type) {
      case "check":
      case "suggest":
        return respond(async () => {
          await wordsSynced;
          return engine(message);
        }, sendResponse);
      case "addWord":
        return respond(() => storeWord(message.word), sendResponse);
      case "count": {
        const tabId = sender.tab?.id;
        if (tabId === undefined) return false;
        return respond(() => recordCount(tabId, sender.frameId ?? 0, message.count, message.reset), sendResponse);
      }
      case "tabCount":
        return respond(() => tabCount(message.tabId), sendResponse);
      default:
        return false;
    }
  },
);

chrome.storage.onChanged.addListener((changes, area) => {
  const changed = changedSettings(changes, area);
  if (!changed) return;
  if (changed.words) wordsSynced = pushWords(changed.words).catch(() => undefined);
  if (changed.lang) {
    badgeLang = changed.lang;
    void chrome.storage.session.get(null).then(async (all) => {
      for (const [key, counts] of Object.entries(all)) {
        if (key.startsWith("count:")) await paintBadge(Number(key.slice(6)), total(counts as FrameCounts));
      }
    });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void chrome.storage.session.remove(countKey(tabId));
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.action.setBadgeBackgroundColor({ color: "#c5221f" });
  void chrome.action.setBadgeTextColor?.({ color: "#ffffff" });
});
