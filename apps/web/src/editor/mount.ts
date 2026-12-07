import {
  history,
  historyKeymap,
  insertNewline,
  isolateHistory,
  standardKeymap,
  undo,
} from "@codemirror/commands";
import { linter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { EditorState, Prec } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  keymap,
  placeholder,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { normalize, tokenize } from "bengali-spell-checker";
import { deleteByCluster, moveByCluster, moveToLineEdge, selectByCluster, selectToLineEdge } from "./graphemes.ts";
import { loadUserWords, saveUserWords } from "../dictionary.ts";
import { saveDraft } from "../prefs.ts";
import { SpellClient, Stopped } from "../spell/client.ts";
import {
  afterEdit,
  gaps,
  markAt,
  mergeRanges,
  pickChunk,
  replaceFlags,
  snapRange,
} from "../spell/coverage.ts";
import type { Flag, FlagKind } from "../spell/protocol.ts";

const CHUNK = 8_000;

export interface SuggestionTarget {
  id: number;
  word: string;
  from: number;
  to: number;
  kind: FlagKind;
  rect: { left: number; top: number; width: number; height: number };
  keyboard: boolean;
  /** Opened by misspelling navigation, so acting on it moves on to the next one. */
  review: boolean;
}

export interface EditorCallbacks {
  onWords: (count: number) => void;
  /** `done` is false while part of the text is still waiting to be checked. */
  onFlags: (count: number, done: boolean) => void;
  onStatus: (status: "loading" | "ready" | "error", message?: string) => void;
  onOpen: (target: SuggestionTarget | null) => void;
}

export interface EditorOptions {
  doc: string;
  strict: boolean;
}

export interface EditorHandle {
  setStrict: (strict: boolean) => void;
  replace: (from: number, to: number, word: string, insert: string, focus?: boolean) => boolean;
  /** Selects and opens the next or previous flag once the text is fully checked. False when none is left. */
  next: (direction: 1 | -1, review: boolean) => Promise<boolean>;
  undo: () => void;
  ignore: (word: string) => void;
  addWord: (word: string) => Promise<boolean>;
  openFile: (text: string) => void;
  clear: () => void;
  text: () => string;
  focus: () => void;
  suggest: (word: string) => Promise<string[]>;
  retry: () => Promise<void>;
  destroy: () => void;
}

export function mountEditor(parent: HTMLElement, callbacks: EditorCallbacks, options: EditorOptions): EditorHandle {
  const userWords = loadUserWords();
  const ignored: string[] = [];
  const client = new SpellClient(userWords);
  let strict = options.strict;
  let ready = false;
  let failed = false;
  let epoch = 0;
  let flags: Flag[] = [];
  let covered = [] as { from: number; to: number }[];
  let diagnostics: Diagnostic[] = [];
  let nextId = 1;
  let menuOpen = false;
  let down: { x: number; y: number } | null = null;
  let schedule = (_delay: number) => {};
  let quietUntil = 0;
  let draftTimer = 0;
  let waiters: (() => void)[] = [];

  const settled = () => ready && gaps(view.state.doc.length, covered).length === 0;

  const release = () => {
    const pending = waiters;
    waiters = [];
    for (const resolve of pending) resolve();
  };

  const reportFlags = () => {
    const done = settled();
    callbacks.onFlags(flags.length, done);
    if (done || failed) release();
  };

  const publish = () => {
    diagnostics = toDiagnostics(flags, view.state.doc.length);
    reportFlags();
    // forceLinting only runs a linter that is already scheduled, so push the marks directly.
    view.dispatch(setDiagnostics(view.state, diagnostics));
  };

  const flushDraft = () => {
    window.clearTimeout(draftTimer);
    draftTimer = 0;
    saveDraft(view.state.doc.toString());
  };

  const closeMenu = () => {
    if (!menuOpen) return;
    menuOpen = false;
    callbacks.onOpen(null);
  };

  const openFlag = (editor: EditorView, flag: Flag, keyboard: boolean, review: boolean): boolean => {
    const rect = flagRect(editor, flag);
    if (!rect) return false;
    menuOpen = true;
    callbacks.onOpen({
      id: nextId++,
      word: flag.word,
      from: flag.from,
      to: flag.to,
      kind: flag.kind,
      rect,
      keyboard,
      review,
    });
    return true;
  };

  const openAt = (editor: EditorView, pos: number, keyboard: boolean): boolean => {
    const flag = markAt(flags, pos);
    return flag ? openFlag(editor, flag, keyboard, false) : false;
  };

  const go = (direction: 1 | -1, review: boolean): boolean => {
    const { from, to } = view.state.selection.main;
    let flag: Flag | undefined;
    if (direction > 0) flag = flags.find((item) => item.from >= to) ?? flags[0];
    else {
      for (const item of flags) if (item.to <= from) flag = item;
      flag ??= flags[flags.length - 1];
    }
    if (!flag) return false;
    const target = flag;
    closeMenu();
    view.dispatch({
      selection: { anchor: target.from, head: target.to },
      effects: EditorView.scrollIntoView(target.from, { y: "center" }),
    });
    // Wait for CodeMirror's measure pass and the scroll it causes, so the popover anchors to the final spot.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        quietUntil = performance.now() + 200;
        openFlag(view, target, true, review);
      }),
    );
    return true;
  };

  const driver = ViewPlugin.fromClass(
    class {
      timer = 0;
      running = false;
      again = false;
      dead = false;

      constructor(readonly editor: EditorView) {
        schedule = (delay: number) => this.arm(delay);
        this.arm(300);
      }

      arm(delay: number) {
        window.clearTimeout(this.timer);
        this.timer = window.setTimeout(() => void this.run(), delay);
      }

      update(update: ViewUpdate) {
        if (this.dead || (!update.docChanged && !update.viewportChanged)) return;
        if (update.docChanged) {
          let edits = 0;
          let editFrom = 0;
          let editTo = 0;
          let inserted = "";
          update.changes.iterChanges((fromA, toA, _fromB, _toB, insert) => {
            edits += 1;
            editFrom = fromA;
            editTo = toA;
            inserted = insert.toString();
          });
          const text = update.state.doc.toString();
          if (edits > 1) {
            flags = [];
            covered = [];
          } else if (edits === 1) {
            const next = afterEdit(flags, covered, editFrom, editTo, inserted, text);
            flags = next.flags;
            covered = next.covered;
          }
          diagnostics = toDiagnostics(flags, text.length);
          reportFlags();
          callbacks.onWords(tokenize(text).length);
          closeMenu();
          window.clearTimeout(draftTimer);
          draftTimer = window.setTimeout(flushDraft, 400);
          this.arm(update.view.composing ? 200 : waiters.length > 0 ? 0 : 300);
          return;
        }
        const text = update.state.doc.toString();
        if (pickChunk(text.length, covered, update.view.viewport, CHUNK)) this.arm(80);
      }

      async run() {
        if (this.dead) return;
        if (failed || !ready) return;
        if (this.editor.composing) {
          this.arm(200);
          return;
        }
        if (this.running) {
          this.again = true;
          return;
        }
        const text = this.editor.state.doc.toString();
        const chunk = pickChunk(text.length, covered, this.editor.viewport, CHUNK);
        if (!chunk) return;
        const snapped = snapRange(text, chunk);
        if (snapped.to <= snapped.from) return;
        // One extra character so an abbreviation dot after the slice is visible to the checker.
        const slice = text.slice(snapped.from, Math.min(text.length, snapped.to + 1));
        const doc = this.editor.state.doc;
        const seen = epoch;
        this.running = true;
        try {
          const found = await client.check(slice, strict);
          if (this.dead) return;
          if (this.editor.state.doc !== doc || seen !== epoch) {
            this.again = true;
            return;
          }
          const fresh = found
            .map((flag) => ({ ...flag, from: flag.from + snapped.from, to: flag.to + snapped.from }))
            .filter((flag) => flag.from >= snapped.from && flag.to <= snapped.to && flag.from < flag.to);
          flags = replaceFlags(flags, snapped, fresh);
          covered = mergeRanges([...covered, snapped]);
          publish();
          if (pickChunk(this.editor.state.doc.length, covered, this.editor.viewport, CHUNK)) this.arm(0);
        } catch (error) {
          if (error instanceof Stopped || this.dead) return;
          failed = true;
          release();
          callbacks.onStatus("error", error instanceof Error ? error.message : "Spell checker failed");
        } finally {
          this.running = false;
          if (this.again && !this.dead) {
            this.again = false;
            this.arm(0);
          }
        }
      }

      destroy() {
        this.dead = true;
        window.clearTimeout(this.timer);
      }
    },
  );

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: options.doc,
      selection: { anchor: options.doc.length },
      extensions: [
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        placeholder(emptyHint()),
        EditorView.contentAttributes.of({
          "aria-label": "Bengali text",
          "aria-describedby": "editor-help",
          lang: "bn",
          spellcheck: "false",
          autocorrect: "off",
          autocapitalize: "off",
        }),
        Prec.high(
          keymap.of([
            { key: "Enter", run: insertNewline, shift: insertNewline },
            { key: "ArrowRight", run: moveByCluster(true), shift: selectByCluster(true), preventDefault: true },
            { key: "ArrowLeft", run: moveByCluster(false), shift: selectByCluster(false), preventDefault: true },
            { key: "Home", run: moveToLineEdge(false), shift: selectToLineEdge(false), preventDefault: true },
            { key: "End", run: moveToLineEdge(true), shift: selectToLineEdge(true), preventDefault: true },
            { key: "Backspace", run: deleteByCluster(false), preventDefault: true },
            { key: "Delete", run: deleteByCluster(true), preventDefault: true },
            {
              key: "Mod-.",
              run: (editor) => openAt(editor, editor.state.selection.main.head, true),
            },
          ]),
        ),
        keymap.of([...standardKeymap, ...historyKeymap]),
        EditorView.domEventHandlers({
          mousedown(event) {
            down = { x: event.clientX, y: event.clientY };
            return false;
          },
          click(event, editor) {
            if (event.button !== 0) return false;
            if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) return false;
            const pos = editor.posAtCoords({ x: event.clientX, y: event.clientY });
            if (pos == null) return false;
            openAt(editor, pos, false);
            return false;
          },
          contextmenu(event, editor) {
            const pos =
              event.button === 0
                ? editor.state.selection.main.head
                : editor.posAtCoords({ x: event.clientX, y: event.clientY }) ?? editor.state.selection.main.head;
            if (!openAt(editor, pos, event.button === 0)) return false;
            event.preventDefault();
            return true;
          },
        }),
        driver,
        linter(() => diagnostics, { delay: 0, tooltipFilter: () => [] }),
      ],
    }),
  });

  view.scrollDOM.addEventListener(
    "scroll",
    () => {
      if (performance.now() >= quietUntil) closeMenu();
    },
    { passive: true },
  );
  window.addEventListener("pagehide", flushDraft);
  view.contentDOM.addEventListener("compositionend", () => schedule(0));

  const replaceDocument = (text: string, userEvent: string) => {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      selection: { anchor: text.length },
      userEvent,
      annotations: isolateHistory.of("full"),
    });
    view.focus();
  };

  callbacks.onWords(tokenize(options.doc).length);
  callbacks.onFlags(0, false);
  callbacks.onStatus("loading");
  void client.ready.then(
    () => {
      ready = true;
      callbacks.onStatus("ready");
      reportFlags();
      schedule(0);
    },
    (error: unknown) => {
      if (error instanceof Stopped) return;
      failed = true;
      release();
      callbacks.onStatus("error", error instanceof Error ? error.message : "The dictionary could not be loaded");
    },
  );

  return {
    setStrict(next) {
      if (strict === next) return;
      strict = next;
      epoch += 1;
      flags = [];
      covered = [];
      closeMenu();
      publish();
      schedule(0);
    },
    replace(from, to, word, insert, focus = true) {
      if (view.state.doc.sliceString(from, to) !== word) return false;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
        // isolateHistory keeps the replacement from merging with nearby typing.
        userEvent: "replace",
        annotations: isolateHistory.of("full"),
      });
      if (focus) view.focus();
      return true;
    },
    async next(direction, review) {
      if (ready && !failed && !settled()) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          schedule(0);
        });
      }
      return go(direction, review);
    },
    undo() {
      undo(view);
      view.focus();
    },
    ignore(word) {
      epoch += 1;
      ignored.push(word);
      const key = normalize(word);
      flags = flags.filter((flag) => normalize(flag.word) !== key);
      publish();
      void client.add(word).catch((error: unknown) => {
        if (error instanceof Stopped) return;
        failed = true;
        callbacks.onStatus("error", error instanceof Error ? error.message : "Could not ignore that word");
      });
    },
    async addWord(word) {
      epoch += 1;
      const key = normalize(word);
      if (!userWords.some((item) => normalize(item) === key)) userWords.push(word);
      const saved = saveUserWords(userWords);
      await client.add(word);
      flags = flags.filter((flag) => normalize(flag.word) !== key);
      publish();
      return saved;
    },
    openFile(text) {
      replaceDocument(text, "file");
    },
    clear() {
      replaceDocument("", "clear");
    },
    text() {
      return view.state.doc.toString();
    },
    focus() {
      view.focus();
    },
    suggest(word) {
      return client.suggest(word, strict);
    },
    async retry() {
      epoch += 1;
      failed = false;
      ready = false;
      callbacks.onStatus("loading");
      try {
        await client.restart([...userWords, ...ignored]);
        ready = true;
        flags = [];
        covered = [];
        callbacks.onStatus("ready");
        publish();
        schedule(0);
      } catch (error) {
        if (error instanceof Stopped) return;
        failed = true;
        callbacks.onStatus("error", error instanceof Error ? error.message : "The dictionary could not be loaded");
      }
    },
    destroy() {
      flushDraft();
      window.removeEventListener("pagehide", flushDraft);
      release();
      view.destroy();
      client.dispose();
    },
  };
}

function emptyHint(): HTMLElement {
  const hint = document.createElement("span");
  hint.className = "empty-hint";
  const title = document.createElement("span");
  title.className = "empty-title";
  title.lang = "bn";
  title.textContent = "এখানে বাংলা লিখুন বা পেস্ট করুন";
  const detail = document.createElement("span");
  detail.className = "empty-detail";
  detail.lang = "en";
  detail.textContent =
    "Type or paste Bangla text. Misspelled words get a wavy underline; click or tap one for suggestions. Your text stays in this browser.";
  hint.append(title, detail);
  return hint;
}

function toDiagnostics(flags: Flag[], length: number): Diagnostic[] {
  return flags
    .filter((flag) => flag.from >= 0 && flag.to <= length && flag.from < flag.to)
    .map((flag) => ({
      from: flag.from,
      to: flag.to,
      severity: flag.kind === "error" ? "error" : "warning",
      markClass: flag.kind === "variant" ? "cm-spelling-variant" : undefined,
      message:
        flag.kind === "variant"
          ? `${flag.word} is not the Bangla Academy spelling`
          : `${flag.word} is misspelled`,
      source: "bengali-spell-checker",
    }));
}

function flagRect(view: EditorView, flag: Flag): SuggestionTarget["rect"] | null {
  const start = view.coordsAtPos(flag.from);
  const end = view.coordsAtPos(flag.to, -1);
  if (!start || !end) return null;
  const left = Math.min(start.left, end.left);
  const right = Math.max(start.right, end.right);
  const top = Math.min(start.top, end.top);
  const bottom = Math.max(start.bottom, end.bottom);
  // The squiggle hangs below the glyph box. Extend the anchor so the popover clears it.
  return {
    left,
    top,
    width: Math.max(8, right - left),
    height: Math.max(1, bottom - top) + 14,
  };
}
