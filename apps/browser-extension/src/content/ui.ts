export const ERROR_COLOR = "#d93025";
export const VARIANT_COLOR = "#e8710a";

export const POPOVER_TAG = "bnspell-popover";

export const HIGHLIGHT_ERROR = "bnspell-error";
export const HIGHLIGHT_VARIANT = "bnspell-variant";

const HIGHLIGHT_CSS = `
::highlight(${HIGHLIGHT_ERROR}) {
  text-decoration: underline wavy ${ERROR_COLOR};
  text-decoration-skip-ink: none;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.2em;
}
::highlight(${HIGHLIGHT_VARIANT}) {
  text-decoration: underline wavy ${VARIANT_COLOR};
  text-decoration-skip-ink: none;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.2em;
}`;

const styles = new WeakMap<Node, HTMLStyleElement>();

/** `::highlight()` rules only reach elements in the same tree scope, so each shadow root needs its own copy. */
export function ensureHighlightStyle(scope: Document | ShadowRoot): void {
  let style = styles.get(scope);
  if (style?.isConnected) return;
  if (!style) {
    style = document.createElement("style");
    style.dataset.bnspell = "";
    style.textContent = HIGHLIGHT_CSS;
    styles.set(scope, style);
  }
  const parent = scope instanceof Document ? (scope.head ?? scope.documentElement) : scope;
  parent.append(style);
}

const LAYER_CSS = `
:host { all: initial; }
.box {
  position: fixed;
  overflow: hidden;
  pointer-events: none;
  contain: strict;
}
.content {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  color: transparent;
  -webkit-text-fill-color: transparent;
  border: 0;
  margin: 0;
}
.content > div { min-height: 0; }
.mark {
  text-decoration: underline wavy ${ERROR_COLOR};
  text-decoration-skip-ink: none;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.2em;
}
.mark.variant { text-decoration-color: ${VARIANT_COLOR}; }
.squiggle {
  position: fixed;
  height: 4px;
  pointer-events: none;
  background: repeating-linear-gradient(135deg, transparent 0 1.5px, var(--c) 1.5px 3px, transparent 3px 4px);
}
`;

/**
 * Fixed-position layer for textarea mirrors and the underline fallback. It sits on the root
 * element in a shadow root, so page CSS cannot reach it and it cannot affect the page.
 */
export class Layer {
  readonly host: HTMLElement;
  readonly root: ShadowRoot;

  constructor() {
    this.host = document.createElement("bnspell-layer");
    const style = this.host.style;
    for (const [name, value] of [
      ["position", "fixed"],
      ["top", "0"],
      ["left", "0"],
      ["width", "0"],
      ["height", "0"],
      ["overflow", "visible"],
      ["z-index", "2147483646"],
      ["pointer-events", "none"],
      ["display", "block"],
    ] as const) {
      style.setProperty(name, value, "important");
    }
    this.root = this.host.attachShadow({ mode: "open" });
    const css = document.createElement("style");
    css.textContent = LAYER_CSS;
    this.root.append(css);
  }

  mount(): void {
    if (!this.host.isConnected) document.documentElement.append(this.host);
  }

  unmount(): void {
    this.host.remove();
  }
}

/** Rectangle where `element` is actually visible: inside the viewport and every clipping ancestor. */
export function visibleRect(element: Element, rect: DOMRect): DOMRect | null {
  let left = Math.max(rect.left, 0);
  let top = Math.max(rect.top, 0);
  let right = Math.min(rect.right, document.documentElement.clientWidth || innerWidth);
  let bottom = Math.min(rect.bottom, document.documentElement.clientHeight || innerHeight);
  for (let node = parentAcrossShadow(element); node && node !== document.documentElement; node = parentAcrossShadow(node)) {
    const style = getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible" && style.contain === "none") continue;
    const clip = node.getBoundingClientRect();
    if (style.overflowX !== "visible") {
      left = Math.max(left, clip.left);
      right = Math.min(right, clip.right);
    }
    if (style.overflowY !== "visible") {
      top = Math.max(top, clip.top);
      bottom = Math.min(bottom, clip.bottom);
    }
  }
  if (right <= left || bottom <= top) return null;
  return new DOMRect(left, top, right - left, bottom - top);
}

function parentAcrossShadow(node: Element): Element | null {
  if (node.parentElement) return node.parentElement;
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/** Whether something else (a dialog, a menu) is painted over the middle of `rect`. Our own menu does not count. */
export function covered(element: Element, rect: DOMRect): boolean {
  const scope = element.getRootNode() as Document | ShadowRoot;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  let top = scope.elementFromPoint?.(x, y);
  if (top?.localName === POPOVER_TAG) top = scope.elementsFromPoint(x, y).find((hit) => hit.localName !== POPOVER_TAG) ?? null;
  return !!top && top !== element && !element.contains(top) && !top.contains(element);
}
