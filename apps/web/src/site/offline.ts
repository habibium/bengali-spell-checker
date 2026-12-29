import { isInstalled } from "./install.ts";

/** Saves the site for offline use once the page has finished loading. */
export function saveForOffline(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  // The copy is about 2 MB, so with Data Saver on only people who open the editor download it.
  if (saveData && !location.pathname.endsWith("/editor/")) return;

  const start = async () => {
    try {
      await navigator.serviceWorker.register("/sw.js");
      const { active } = await navigator.serviceWorker.ready;
      if (!saveData) active?.postMessage("pictures");
      if (isInstalled()) await navigator.storage?.persist?.();
    } catch {
      // Private windows can refuse; the site then works online only.
    }
  };
  if (document.readyState === "complete") void start();
  else addEventListener("load", () => void start(), { once: true });
}
