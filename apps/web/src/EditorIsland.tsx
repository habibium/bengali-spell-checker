import { useEffect, useState } from "react";
import { App } from "./App.tsx";
import { editorStrings, type Lang } from "./editor/strings.ts";

const hasPopover = () => Object.hasOwn(HTMLElement.prototype, "popover");

export default function EditorIsland({ lang }: { lang: Lang }) {
  const [ready, setReady] = useState(hasPopover);

  useEffect(() => {
    if (ready) return;
    void import("@oddbird/popover-polyfill").then(() => setReady(true));
  }, [ready]);

  return ready ? <App strings={editorStrings[lang]} /> : null;
}
