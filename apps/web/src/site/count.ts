import { INSTALL_HOSTS, type Counted, type CountEvent } from "./events.ts";

const url = new URL(location.href);
const from = url.searchParams.get("from") ?? "";
let referrer = "";
try {
  referrer = new URL(document.referrer).hostname;
} catch {}

/** Counts something without cookies or anything the visitor typed. */
export function count(event: CountEvent, target = ""): void {
  if (navigator.webdriver) return;
  const body: Counted = {
    event,
    path: url.pathname,
    target,
    from,
    referrer,
    title: document.title,
    screen: `${screen.width}x${screen.height}`,
    language: navigator.language,
  };
  navigator.sendBeacon("/count", JSON.stringify(body));
}

let editorOpened = false;

/** The checker also reports ready after a restart, which is not another visit. */
export function countEditor(): void {
  if (!editorOpened) count("editor");
  editorOpened = true;
}

/** Counts this page and clicks on its install links. */
export function countPage(): void {
  count("view");
  if (from) {
    // Someone who copies the address should not pass the tag on.
    url.searchParams.delete("from");
    history.replaceState(history.state, "", url);
  }
  const onClick = (event: MouseEvent) => {
    if (event.type === "auxclick" && event.button !== 1) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    const target = link && INSTALL_HOSTS[link.hostname];
    if (target) count("install", target);
  };
  addEventListener("click", onClick);
  addEventListener("auxclick", onClick);
}
