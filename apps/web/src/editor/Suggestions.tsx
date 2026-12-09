import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SuggestionTarget } from "./mount.ts";
import type { EditorStrings } from "./strings.ts";

interface SuggestionsProps {
  strings: EditorStrings;
  target: SuggestionTarget | null;
  suggest: (word: string) => Promise<string[]>;
  onClose: () => void;
  onReplace: (suggestion: string) => void;
  onIgnore: () => void;
  onAdd: () => void;
  onFocusEditor: () => void;
}

export function Suggestions({
  strings: t,
  target,
  suggest,
  onClose,
  onReplace,
  onIgnore,
  onAdd,
  onFocusEditor,
}: SuggestionsProps) {
  const popRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const escaped = useRef(false);
  const focused = useRef(false);
  const [suggestions, setSuggestions] = useState<string[] | null>(null);

  useEffect(() => {
    focused.current = false;
    if (!target) {
      setSuggestions(null);
      return;
    }
    let live = true;
    setSuggestions(null);
    suggest(target.word)
      .then((list) => {
        if (!live) return;
        setSuggestions([...new Set(list)].filter((item) => item !== target.word));
      })
      .catch(() => {
        if (live) setSuggestions([]);
      });
    return () => {
      live = false;
    };
  }, [suggest, target]);

  useLayoutEffect(() => {
    const pop = popRef.current;
    const anchor = anchorRef.current;
    if (!pop) return;
    if (!target || !anchor) {
      if (pop.matches(":popover-open")) pop.hidePopover();
      return;
    }
    const show = pop.showPopover as (options?: { source?: HTMLElement }) => void;
    if (!pop.matches(":popover-open")) {
      if (CSS.supports("position-area: block-end")) show.call(pop, { source: anchor });
      else show.call(pop);
    }
    if (!CSS.supports("position-area: block-end")) placeFallback(pop, target.rect);
  }, [target]);

  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!target || !pop || CSS.supports("position-area: block-end")) return;
    if (pop.matches(":popover-open")) placeFallback(pop, target.rect);
  }, [suggestions, target]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    menu.setAttribute("focusgroup", "menu nomemory");
    if ("focusGroup" in HTMLElement.prototype) return;
    menu.setAttribute("role", "menu");
    for (const button of menu.querySelectorAll("button:not([role])")) {
      button.setAttribute("role", "menuitem");
    }
    const onKeyDown = (event: Event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const items = [...menu.querySelectorAll("button")].filter(
        (item) => item.closest("[focusgroup]") === menu && !item.disabled,
      );
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      if (current < 0) return;
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : (current + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
      event.preventDefault();
      event.stopImmediatePropagation();
      items[next]?.focus({ preventScroll: true });
    };
    menu.addEventListener("keydown", onKeyDown, true);
    return () => menu.removeEventListener("keydown", onKeyDown, true);
  });

  useEffect(() => {
    if (!target?.keyboard || focused.current || suggestions === null) return;
    const button = menuRef.current?.querySelector("button:not(:disabled)");
    if (!(button instanceof HTMLElement)) return;
    button.focus();
    focused.current = true;
  }, [target, suggestions]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") escaped.current = true;
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const rect = target?.rect;
  return (
    <>
      <div
        ref={anchorRef}
        className="suggest-anchor"
        style={
          rect
            ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
            : { left: 0, top: 0, width: 0, height: 0 }
        }
      />
      <div
        ref={popRef}
        className="suggest-popover"
        popover="auto"
        onToggle={(event) => {
          if (event.newState !== "closed") return;
          const restore = escaped.current;
          escaped.current = false;
          onClose();
          if (restore) onFocusEditor();
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (next instanceof Node && popRef.current?.contains(next)) return;
          if (popRef.current?.matches(":popover-open")) popRef.current.hidePopover();
        }}
      >
        {target ? (
          <>
            <p className="suggest-word" lang="bn">
              {target.word}
            </p>
            {target.kind === "variant" ? (
              <p className="suggest-note">{t.variantNote}</p>
            ) : null}
            {suggestions === null ? <p className="suggest-note">{t.lookingUp}</p> : null}
            {suggestions?.length === 0 ? <p className="suggest-note">{t.noSuggestions}</p> : null}
            <div ref={menuRef} aria-label={t.suggestionsFor(target.word)} aria-busy={suggestions === null}>
              {suggestions?.map((suggestion) => (
                <button key={suggestion} type="button" lang="bn" onClick={() => onReplace(suggestion)}>
                  {suggestion}
                </button>
              ))}
              {suggestions && suggestions.length > 0 ? <hr /> : null}
              <button type="button" onClick={onIgnore}>
                {t.ignore}
              </button>
              <button type="button" onClick={onAdd}>
                {t.addWord}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

function placeFallback(pop: HTMLElement, rect: { left: number; top: number; width: number; height: number }) {
  const margin = 8;
  pop.style.left = `${rect.left}px`;
  pop.style.top = `${rect.top + rect.height + margin}px`;
  const box = pop.getBoundingClientRect();
  let top = rect.top + rect.height + margin;
  let left = rect.left;
  if (top + box.height > window.innerHeight - margin) top = Math.max(margin, rect.top - box.height - margin);
  if (left + box.width > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - box.width - margin);
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
}
