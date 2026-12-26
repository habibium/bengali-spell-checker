import { STRINGS, WEBSITE, type Strings } from "../shared/i18n.ts";
import { unwrap, type BackgroundRequest, type Reply, type TabRequest, type TabStatus } from "../shared/protocol.ts";
import { changedSettings, readSettings, siteKey, writeSettings, type Lang, type Settings } from "../shared/settings.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const count = $("count");
const notice = $("notice");
const run = $<HTMLButtonElement>("run");
const site = $<HTMLInputElement>("site");
const siteName = $("site-name");
const strict = $<HTMLInputElement>("strict");
const website = $<HTMLAnchorElement>("website");
const dictionary = $<HTMLAnchorElement>("dictionary");

let settings: Settings;
let strings: Strings;
let tab: chrome.tabs.Tab | undefined;
let host: string | null = null;
let running = false;
let total: number | null = null;
let probed = false;

function translate(): void {
  strings = STRINGS[settings.lang];
  document.documentElement.lang = strings.lang;
  document.title = strings.name;
  website.href = strings.lang === "bn" ? `${WEBSITE}/bn/` : `${WEBSITE}/`;
  for (const element of document.querySelectorAll<HTMLElement>("[data-text]")) {
    const value = strings[element.dataset.text as keyof Strings];
    if (typeof value === "string") element.textContent = value;
  }
  for (const radio of document.querySelectorAll<HTMLInputElement>("input[name=lang]")) radio.checked = radio.value === settings.lang;
  if (probed) paint();
}

function paint(): void {
  const on = !!host && !settings.disabled.includes(host);
  site.checked = on;
  site.disabled = !host;
  strict.checked = settings.strict;
  siteName.textContent = host === "file://" ? "file://" : (host ?? "");
  $("site-setting").hidden = !host;
  count.removeAttribute("data-state");
  notice.hidden = true;
  run.hidden = true;
  if (!host) {
    count.textContent = strings.unsupported;
    return;
  }
  if (!on) {
    count.textContent = strings.siteOff;
    return;
  }
  if (!running) {
    count.textContent = strings.notRunning;
    run.hidden = false;
    return;
  }
  if (total === null) count.textContent = strings.countPending;
  else if (total === 0) count.textContent = strings.countNone;
  else {
    count.textContent = strings.count(total);
    count.dataset.state = "errors";
  }
}

async function send<T>(message: BackgroundRequest): Promise<T> {
  return unwrap(await chrome.runtime.sendMessage<BackgroundRequest, Reply<T>>(message));
}

/**
 * The content script reports its own site, so the popup needs no host permission to know it.
 * Without a content script, the URL comes from the activeTab grant that clicking the icon gives.
 */
async function probe(): Promise<void> {
  if (tab?.id === undefined) return;
  let status: TabStatus | undefined;
  try {
    status = await chrome.tabs.sendMessage<TabRequest, TabStatus>(tab.id, { type: "ping" }, { frameId: 0 });
  } catch {
    status = undefined;
  }
  running = !!status;
  host = status?.site ?? siteKey(tab.url);
  total = running ? await send<number | null>({ type: "tabCount", tabId: tab.id }).catch(() => null) : null;
  probed = true;
  paint();
}

site.addEventListener("change", async () => {
  if (!host) return;
  const disabled = settings.disabled.filter((item) => item !== host);
  if (!site.checked) disabled.push(host);
  await writeSettings({ disabled });
});

strict.addEventListener("change", () => void writeSettings({ strict: strict.checked }));

for (const radio of document.querySelectorAll<HTMLInputElement>("input[name=lang]")) {
  radio.addEventListener("change", () => {
    if (radio.checked) void writeSettings({ lang: radio.value as Lang });
  });
}

// Uses the activeTab grant from opening this popup, for sites the user has not given standing access to.
run.addEventListener("click", async () => {
  if (tab?.id === undefined) return;
  run.disabled = true;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] });
  } catch {
    notice.textContent = strings.unsupported;
    notice.hidden = false;
  }
  run.disabled = false;
  await probe();
});

dictionary.addEventListener("click", (event) => {
  event.preventDefault();
  void chrome.runtime.openOptionsPage();
  window.close();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && tab?.id !== undefined && `count:${tab.id}` in changes) {
    void probe();
    return;
  }
  const changed = changedSettings(changes, area);
  if (!changed) return;
  settings = { ...settings, ...changed };
  translate();
  if (changed.disabled) setTimeout(() => void probe(), 300);
});

async function init(): Promise<void> {
  settings = await readSettings();
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  host = siteKey(tab?.url);
  translate();
  await probe();
}

void init();
