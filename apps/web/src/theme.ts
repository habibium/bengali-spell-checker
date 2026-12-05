const STORAGE_KEY = "color-scheme";

export type Scheme = "light" | "dark";

function meta(): HTMLMetaElement | null {
  return document.querySelector('meta[name="color-scheme"]');
}

export function systemScheme(): Scheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function renderedScheme(): Scheme {
  const content = meta()?.getAttribute("content");
  if (content === "light" || content === "dark") return content;
  return systemScheme();
}

export function toggleScheme(): void {
  const next: Scheme = renderedScheme() === "dark" ? "light" : "dark";
  const system = systemScheme();
  try {
    if (next === system) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage can throw when site data is blocked. The meta tag still updates this visit.
  }
  meta()?.setAttribute("content", next === system ? "light dark" : next);
}

export function subscribeScheme(onChange: () => void): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    const value = event.newValue;
    meta()?.setAttribute("content", value === "light" || value === "dark" ? value : "light dark");
    onChange();
  };
  media.addEventListener("change", onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("storage", onStorage);
  };
}
