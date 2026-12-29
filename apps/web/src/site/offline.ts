import { isInstalled } from "./install.ts";

const saveData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Saves the site for offline use. */
export async function saveForOffline(): Promise<void> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
    const { active } = await navigator.serviceWorker.ready;
    if (!saveData()) active?.postMessage("pictures");
    if (isInstalled()) await navigator.storage?.persist?.();
  } catch {
    // Private windows can refuse; the site then works online only.
  }
}

/** The editor saves the site itself once it is ready, so the copy does not slow down its dictionary. */
export function saveAfterLoad(): void {
  if (location.pathname.endsWith("/editor/") || saveData()) return;
  if (document.readyState === "complete") void saveForOffline();
  else addEventListener("load", () => void saveForOffline(), { once: true });
}
