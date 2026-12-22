import type { Strings } from "../shared/i18n.ts";
import type { Flag } from "../shared/protocol.ts";
import { POPOVER_TAG } from "./ui.ts";

export interface PopoverActions {
  suggest(): Promise<string[]>;
  replace(text: string): Promise<boolean>;
  ignore(): void;
  add(): void;
  /** Called after the popover closes itself, with whether focus should go back to the field. */
  closed(refocus: boolean): void;
}

const CSS = `
:host { all: initial; }
.card {
  --bg: #ffffff;
  --fg: #1f1f1f;
  --muted: #5f6368;
  --line: #dadce0;
  --hover: #eef3fd;
  --accent: #0b57d0;
  --danger: #b3261e;
  box-sizing: border-box;
  min-width: 13rem;
  max-width: min(20rem, calc(100vw - 16px));
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--bg);
  color: var(--fg);
  box-shadow: 0 8px 28px rgb(0 0 0 / 0.18), 0 1px 3px rgb(0 0 0 / 0.12);
  font: 15px/1.45 "Noto Sans Bengali", "Hind Siliguri", "Nirmala UI", "Vrinda", system-ui, sans-serif;
  text-align: start;
}
@media (prefers-color-scheme: dark) {
  .card {
    --bg: #2b2c2f;
    --fg: #e8eaed;
    --muted: #b0b3b8;
    --line: #44464b;
    --hover: #3a3f4b;
    --accent: #a8c7fa;
    --danger: #f2b8b5;
  }
}
.list { display: flex; flex-direction: column; }
button {
  all: unset;
  box-sizing: border-box;
  display: block;
  width: 100%;
  padding: 6px 10px;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  color: inherit;
  overflow-wrap: anywhere;
}
button:hover { background: var(--hover); }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.suggestion { font-weight: 600; font-size: 16px; }
.action { color: var(--muted); font-size: 14px; }
.status, .note, .error { margin: 0; padding: 6px 10px; font-size: 14px; color: var(--muted); }
.error { color: var(--danger); }
hr { border: 0; border-top: 1px solid var(--line); margin: 4px 2px; }
`;

/** One suggestion menu per page, shown in the top layer so page stacking cannot hide it. */
export class SuggestionPopover {
  private readonly host: HTMLElement;
  private readonly card: HTMLDivElement;
  private actions: PopoverActions | null = null;
  private openedAt = 0;
  private token = 0;
  private readonly abort = new AbortController();

  constructor(private strings: Strings) {
    this.host = document.createElement(POPOVER_TAG);
    const style = this.host.style;
    for (const [name, value] of [
      ["position", "fixed"],
      ["inset", "auto"],
      ["margin", "0"],
      ["padding", "0"],
      ["border", "0"],
      ["background", "transparent"],
      ["overflow", "visible"],
      ["width", "auto"],
      ["height", "auto"],
      ["z-index", "2147483647"],
      ["display", "none"],
      ["color-scheme", "light dark"],
    ] as const) {
      style.setProperty(name, value, "important");
    }
    if ("popover" in HTMLElement.prototype) this.host.setAttribute("popover", "manual");
    // Open, so tests can reach it; it only holds text the page already has, and clicks must be trusted.
    const root = this.host.attachShadow({ mode: "open" });
    const css = document.createElement("style");
    css.textContent = CSS;
    this.card = document.createElement("div");
    this.card.className = "card";
    this.card.setAttribute("role", "menu");
    root.append(css, this.card);

    // Keep focus and selection in the page's editor when a button is clicked.
    this.card.addEventListener("mousedown", (event) => event.preventDefault());
    this.card.addEventListener("keydown", (event) => this.keydown(event));
    const signal = this.abort.signal;
    addEventListener(
      "mousedown",
      (event) => {
        if (this.isOpen && !event.composedPath().includes(this.host)) this.close(false);
      },
      { capture: true, signal },
    );
    addEventListener(
      "scroll",
      () => {
        if (this.isOpen && performance.now() - this.openedAt > 250) this.close(false);
      },
      { capture: true, passive: true, signal },
    );
    addEventListener("blur", () => this.close(false), { signal });
  }

  get isOpen(): boolean {
    return this.actions !== null;
  }

  setStrings(strings: Strings): void {
    this.strings = strings;
  }

  open(flag: Flag, anchor: DOMRect, keyboard: boolean, actions: PopoverActions): void {
    this.close(false);
    this.actions = actions;
    this.openedAt = performance.now();
    const token = ++this.token;
    const strings = this.strings;
    this.card.lang = strings.lang;
    this.card.setAttribute("aria-label", strings.suggestionsFor(flag.word));
    const list = document.createElement("div");
    list.className = "list";
    const status = document.createElement("p");
    status.className = "status";
    status.textContent = strings.lookingUp;
    list.append(status);
    const parts: HTMLElement[] = [];
    if (flag.kind === "variant") {
      const note = document.createElement("p");
      note.className = "note";
      note.textContent = strings.variantNote;
      parts.push(note);
    }
    parts.push(list, document.createElement("hr"));
    parts.push(this.button(strings.ignore, "action", () => this.finish(() => actions.ignore())));
    parts.push(this.button(strings.addWord, "action", () => this.finish(() => actions.add())));
    this.card.replaceChildren(...parts);
    if (!this.host.isConnected) document.documentElement.append(this.host);
    this.host.style.setProperty("display", "block", "important");
    if (this.host.hasAttribute("popover")) {
      try {
        this.host.showPopover();
      } catch {
        // Already showing.
      }
    }
    this.place(anchor);
    if (keyboard) this.focusItem(0);

    void actions.suggest().then(
      (suggestions) => {
        if (token !== this.token) return;
        if (suggestions.length === 0) {
          status.textContent = strings.noSuggestions;
        } else {
          list.replaceChildren(
            ...suggestions.map((word) =>
              this.button(word, "suggestion", async () => {
                const replaced = await actions.replace(word);
                if (token !== this.token) return;
                if (replaced) this.close(false);
                else this.showError(strings.replaceFailed);
              }),
            ),
          );
        }
        this.place(anchor);
        if (keyboard) this.focusItem(0);
      },
      () => {
        if (token === this.token) status.textContent = strings.engineFailed;
      },
    );
  }

  private finish(run: () => void): void {
    run();
    this.close(true);
  }

  private showError(message: string): void {
    const error = document.createElement("p");
    error.className = "error";
    error.setAttribute("role", "alert");
    error.textContent = message;
    this.card.querySelector(".error")?.remove();
    this.card.prepend(error);
  }

  private button(label: string, kind: string, run: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = kind;
    button.setAttribute("role", "menuitem");
    button.tabIndex = -1;
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.isTrusted) run();
    });
    return button;
  }

  private items(): HTMLButtonElement[] {
    return [...this.card.querySelectorAll<HTMLButtonElement>("button")];
  }

  private focusItem(index: number): void {
    const items = this.items();
    if (items.length === 0) return;
    const target = items[(index + items.length) % items.length] as HTMLButtonElement;
    for (const item of items) item.tabIndex = item === target ? 0 : -1;
    target.focus({ preventScroll: true });
  }

  private keydown(event: KeyboardEvent): void {
    const items = this.items();
    const current = items.findIndex((item) => item === (this.card.getRootNode() as ShadowRoot).activeElement);
    switch (event.key) {
      case "ArrowDown":
        this.focusItem(current + 1);
        break;
      case "ArrowUp":
        this.focusItem(current - 1);
        break;
      case "Home":
        this.focusItem(0);
        break;
      case "End":
        this.focusItem(items.length - 1);
        break;
      case "Escape":
      case "Tab":
        this.close(true);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private place(anchor: DOMRect): void {
    const gap = 6;
    const width = this.card.offsetWidth;
    const height = this.card.offsetHeight;
    const viewWidth = document.documentElement.clientWidth || innerWidth;
    const viewHeight = document.documentElement.clientHeight || innerHeight;
    // The squiggle sits below the glyph box, so leave room for it.
    let top = anchor.bottom + gap + 4;
    if (top + height > viewHeight - 8 && anchor.top - gap - height >= 8) top = anchor.top - gap - height;
    const rtl = getComputedStyle(this.card).direction === "rtl";
    let left = rtl ? anchor.right - width : anchor.left;
    left = Math.min(Math.max(8, left), Math.max(8, viewWidth - width - 8));
    this.host.style.setProperty("left", `${Math.round(left)}px`, "important");
    this.host.style.setProperty("top", `${Math.round(Math.max(8, top))}px`, "important");
  }

  close(refocus: boolean): void {
    if (!this.actions) return;
    const actions = this.actions;
    this.actions = null;
    this.token += 1;
    if (this.host.hasAttribute("popover")) {
      try {
        this.host.hidePopover();
      } catch {
        // Not showing.
      }
    }
    this.host.style.setProperty("display", "none", "important");
    this.card.replaceChildren();
    actions.closed(refocus);
  }

  destroy(): void {
    this.close(false);
    this.abort.abort();
    this.host.remove();
  }
}
