import type { InstallWay } from "../editor/strings.ts";
import { count } from "./count.ts";
import { APP_TARGET } from "./events.ts";

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

const REFUSED_KEY = "bnspell.install-refused";
let prompt: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

export function watchInstall(): void {
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    prompt = event as InstallPromptEvent;
    changed();
  });
  addEventListener("appinstalled", () => {
    installed = true;
    prompt = null;
    count("install", APP_TARGET);
    changed();
  });
}

export function onInstallChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isInstalled(): boolean {
  return installed || matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function installWay(): InstallWay | null {
  if (isInstalled()) return null;
  if (prompt) return "button";
  const agent = navigator.userAgent;
  // Browsers inside other apps cannot install anything.
  if (/FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Line\//.test(agent)) return null;
  if (/iPhone|iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Macintosh/.test(agent) && !/Chrome|Firefox/.test(agent) && Number(/Version\/(\d+)/.exec(agent)?.[1]) >= 17) return "mac";
  if (/Android/.test(agent) && /Firefox/.test(agent)) return "menu";
  return null;
}

/** Opens the browser's own install dialog. A prompt event works only once. */
export async function install(): Promise<boolean> {
  const event = prompt;
  prompt = null;
  const result = await event?.prompt();
  changed();
  return result?.outcome === "accepted";
}

export function hasRefused(): boolean {
  try {
    return localStorage.getItem(REFUSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function refuse(): void {
  try {
    localStorage.setItem(REFUSED_KEY, "1");
  } catch {
    // The request still closes for this visit.
  }
}
