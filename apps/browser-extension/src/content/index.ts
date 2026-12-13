import { STRINGS } from "../shared/i18n.ts";
import { unwrap, type BackgroundRequest, type Flag, type Reply, type TabRequest, type TabStatus } from "../shared/protocol.ts";
import { changedSettings, readSettings, siteKey, type Settings } from "../shared/settings.ts";
import { normalize } from "../shared/text.ts";
import { FieldController, type Adapter } from "./controller.ts";
import { EditableAdapter, HighlightPainter, SquigglePainter, type Painter } from "./editable.ts";
import { SuggestionPopover } from "./popover.ts";
import { TextControlAdapter, type TextControl } from "./textcontrol.ts";
import { Layer } from "./ui.ts";

const TEXT_INPUT_TYPES = new Set(["text", "search"]);
const MAX_LENGTH = 5_000_000;

declare global {
  interface Window {
    __bnspell?: boolean;
  }
}

/** The field to check for an event target: a text control, or the root of a contenteditable region. */
function fieldFor(target: EventTarget | null | undefined): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  if (target.closest("bnspell-layer, bnspell-popover")) return null;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    if (target instanceof HTMLInputElement && !TEXT_INPUT_TYPES.has(target.type)) return null;
    if (target.readOnly || target.disabled || target.spellcheck === false) return null;
    return target;
  }
  if (!target.isContentEditable) return null;
  let root = target;
  while (root.parentElement?.isContentEditable) root = root.parentElement;
  return root.spellcheck === false ? null : root;
}

/** The focused element, looking inside open shadow roots. */
function deepActive(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

class Page {
  private settings!: Settings;
  private enabled = false;
  private readonly controllers = new Map<HTMLElement, FieldController>();
  private readonly ignored = new Set<string>();
  private layer: Layer | null = null;
  private painter: Painter | null = null;
  private popover: SuggestionPopover | null = null;
  private listeners: AbortController | null = null;
  private documentObserver: MutationObserver | null = null;
  private sweep: ReturnType<typeof setInterval> | undefined;
  private countTimer: ReturnType<typeof setTimeout> | undefined;
  private reported = -1;
  private resetSent = false;
  private dead = false;

  async start(): Promise<void> {
    this.settings = await readSettings();
    chrome.storage.onChanged.addListener(this.onStorage);
    chrome.runtime.onMessage.addListener(this.onMessage);
    this.setEnabled(this.allowed());
  }

  private allowed(): boolean {
    const site = siteKey(location.href) ?? siteKey(document.referrer || undefined);
    return !site || !this.settings.disabled.includes(site);
  }

  private setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.teardown();
      this.report();
      return;
    }
    this.listen();
    // document.open() erases every event listener on the document. CKEditor 4 and TinyMCE fill
    // their editor iframes that way after load, so listen again when the root element is replaced.
    this.documentObserver = new MutationObserver(() => this.listen());
    this.documentObserver.observe(document, { childList: true });
    this.sweep = setInterval(() => this.prune(), 2000);
    this.consider(deepActive());
  }

  private listen(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();
    const signal = this.listeners.signal;
    const consider = (event: Event) => this.consider(event.composedPath()[0]);
    document.addEventListener("focusin", consider, { capture: true, signal });
    document.addEventListener("input", consider, { capture: true, signal });
    document.addEventListener("click", (event) => this.onClick(event), { capture: true, signal });
    document.addEventListener("contextmenu", (event) => this.onContextMenu(event), { capture: true, signal });
    document.addEventListener("keydown", (event) => this.onKeydown(event), { capture: true, signal });
  }

  private teardown(): void {
    this.listeners?.abort();
    this.listeners = null;
    this.documentObserver?.disconnect();
    this.documentObserver = null;
    clearInterval(this.sweep);
    for (const controller of this.controllers.values()) controller.destroy();
    this.controllers.clear();
    this.popover?.destroy();
    this.popover = null;
    this.layer?.unmount();
    this.layer = null;
    if (this.painter instanceof HighlightPainter) this.painter.dispose();
    this.painter = null;
  }

  private ui(): { layer: Layer; popover: SuggestionPopover } {
    if (!this.layer) this.layer = new Layer();
    this.layer.mount();
    this.popover ??= new SuggestionPopover(STRINGS[this.settings.lang]);
    return { layer: this.layer, popover: this.popover };
  }

  private consider(target: EventTarget | null | undefined): void {
    if (!this.enabled || this.dead) return;
    const field = fieldFor(target);
    if (!field || this.controllers.has(field)) return;
    const { layer } = this.ui();
    const controller = new FieldController({
      check: (text, strict) => this.engine<Flag[]>({ type: "check", text, strict }),
      strict: () => this.settings.strict,
      ignored: (word) => this.ignored.has(normalize(word)),
      counted: () => this.scheduleReport(),
      failed: (error) => this.failed(error),
    });
    let adapter: Adapter;
    if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
      adapter = new TextControlAdapter(field as TextControl, controller, controller.marks, layer);
    } else {
      this.painter ??= HighlightPainter.supported() ? new HighlightPainter() : new SquigglePainter(layer);
      adapter = new EditableAdapter(field, controller, controller.marks, this.painter);
    }
    if (adapter.length() > MAX_LENGTH) {
      adapter.destroy();
      return;
    }
    controller.attach(adapter);
    this.controllers.set(field, controller);
    field.addEventListener("input", () => this.popover?.close(false));
  }

  private prune(): void {
    for (const [field, controller] of this.controllers) {
      if (field.isConnected) continue;
      controller.destroy();
      this.controllers.delete(field);
      this.scheduleReport();
    }
  }

  private controllerFor(target: EventTarget | null | undefined): FieldController | null {
    const field = fieldFor(target);
    return field ? (this.controllers.get(field) ?? null) : null;
  }

  private onClick(event: MouseEvent): void {
    if (event.button !== 0 || event.detail > 1 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const controller = this.controllerFor(event.composedPath()[0]);
    if (!controller) return;
    // Opening on a click that ends a drag selection would fight the user.
    const caret = controller.adapter.caret();
    if (caret === null) return;
    const flag = controller.adapter.hit(event.clientX, event.clientY);
    if (flag) this.open(controller, flag, false);
  }

  private onContextMenu(event: MouseEvent): void {
    if (event.shiftKey) return;
    const controller = this.controllerFor(event.composedPath()[0]);
    if (!controller) return;
    const fromKeyboard = event.button !== 2 && event.clientX === 0 && event.clientY === 0;
    const caret = controller.adapter.caret();
    const flag = fromKeyboard
      ? caret === null
        ? null
        : controller.marks.at(caret)
      : controller.adapter.hit(event.clientX, event.clientY);
    if (!flag) return;
    event.preventDefault();
    event.stopPropagation();
    this.open(controller, flag, fromKeyboard);
  }

  private onKeydown(event: KeyboardEvent): void {
    if (this.popover?.isOpen && !event.composedPath().some((node) => node instanceof Element && node.localName === "bnspell-popover")) {
      if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) this.popover.close(false);
    }
    if (event.key !== "." || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const controller = this.controllerFor(event.composedPath()[0]);
    const caret = controller?.adapter.caret();
    if (!controller || caret == null) return;
    const flag = controller.marks.at(caret);
    if (!flag) return;
    event.preventDefault();
    event.stopPropagation();
    this.open(controller, flag, true);
  }

  private open(controller: FieldController, flag: Flag, keyboard: boolean): void {
    const rect = controller.adapter.rect(flag);
    if (!rect) return;
    const { popover } = this.ui();
    const word = flag.word;
    popover.open(flag, rect, keyboard, {
      suggest: () => this.engine<string[]>({ type: "suggest", word, strict: this.settings.strict }),
      replace: (text) => controller.adapter.replace(flag, text),
      ignore: () => this.ignore(word),
      add: () => {
        this.ignore(word);
        void this.send({ type: "addWord", word }).catch((error: unknown) => this.failed(error));
      },
      closed: (refocus) => {
        if (refocus) controller.adapter.focus();
      },
    });
  }

  private ignore(word: string): void {
    const key = normalize(word);
    this.ignored.add(key);
    for (const controller of this.controllers.values()) controller.dropWhere((flag) => normalize(flag.word) === key);
  }

  private async send<T>(message: BackgroundRequest): Promise<T> {
    if (this.dead) throw new Error("Stopped");
    return unwrap(await chrome.runtime.sendMessage<BackgroundRequest, Reply<T>>(message));
  }

  private engine<T>(message: BackgroundRequest): Promise<T> {
    return this.send<T>(message);
  }

  private failed(error: unknown): void {
    // After an extension update or reload this copy of the script can no longer reach the background.
    if (String(error).includes("Extension context invalidated") || !chrome.runtime?.id) this.die();
  }

  private die(): void {
    if (this.dead) return;
    this.dead = true;
    this.teardown();
    try {
      chrome.storage.onChanged.removeListener(this.onStorage);
      chrome.runtime.onMessage.removeListener(this.onMessage);
    } catch {
      // The context is already gone.
    }
    window.__bnspell = false;
  }

  private total(): number {
    let count = 0;
    for (const controller of this.controllers.values()) count += controller.count;
    return count;
  }

  private scheduleReport(): void {
    clearTimeout(this.countTimer);
    this.countTimer = setTimeout(() => this.report(), 400);
  }

  private report(): void {
    const count = this.enabled ? this.total() : 0;
    if (count === this.reported || this.dead) return;
    this.reported = count;
    const reset = !this.resetSent;
    this.resetSent = true;
    void this.send({ type: "count", count, reset }).catch((error: unknown) => this.failed(error));
  }

  private readonly onStorage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const changed = changedSettings(changes, area);
    if (!changed || this.dead) return;
    const previous = this.settings;
    this.settings = { ...this.settings, ...changed };
    if (changed.lang) this.popover?.setStrings(STRINGS[changed.lang]);
    if (changed.disabled) this.setEnabled(this.allowed());
    if (changed.strict !== undefined && changed.strict !== previous.strict) {
      for (const controller of this.controllers.values()) controller.recheck();
    }
    if (changed.words) {
      const before = new Set(previous.words.map(normalize));
      const after = new Set(changed.words.map(normalize));
      const removed = [...before].some((word) => !after.has(word));
      for (const controller of this.controllers.values()) {
        if (removed) controller.recheck();
        else controller.dropWhere((flag) => after.has(normalize(flag.word)));
      }
    }
  };

  private readonly onMessage = (message: TabRequest, _sender: chrome.runtime.MessageSender, sendResponse: (status: TabStatus) => void) => {
    if (message?.type !== "ping") return false;
    sendResponse({ enabled: this.enabled, count: this.total(), site: siteKey(location.href) ?? siteKey(document.referrer || undefined) });
    return false;
  };
}

if (!window.__bnspell) {
  window.__bnspell = true;
  void new Page().start();
}
