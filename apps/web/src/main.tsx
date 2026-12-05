import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/600.css";

async function boot() {
  if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
    await import("@oddbird/popover-polyfill");
  }
  const root = document.querySelector("#root");
  if (!root) throw new Error("Missing #root");
  createRoot(root).render(<App />);
}

void boot();
