import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { copyText } from "./copy.ts";
import { Suggestions } from "./editor/Suggestions.tsx";
import { mountEditor, type EditorHandle, type SuggestionTarget } from "./editor/mount.ts";
import { readTextFile, saveTextFile } from "./files.ts";
import { Icon } from "./icons.tsx";
import { loadDraft, loadStrict, saveStrict } from "./prefs.ts";
import { renderedScheme, subscribeScheme, toggleScheme, type Scheme } from "./theme.ts";

interface Notice {
  id: number;
  text: string;
  undo?: boolean;
}

const DEFAULT_FILE = "bangla-text.txt";

export function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileName = useRef(DEFAULT_FILE);
  const noticeTimer = useRef(0);
  const noticeId = useRef(0);
  const flagTimer = useRef(0);
  const statusRef = useRef<"loading" | "ready" | "error">("loading");
  const [words, setWords] = useState(0);
  const [flags, setFlags] = useState(0);
  const [checked, setChecked] = useState(false);
  const [strict, setStrict] = useState(loadStrict);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [target, setTarget] = useState<SuggestionTarget | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [scheme, setScheme] = useState<Scheme>(() => renderedScheme());
  const [shortcut] = useState(() => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘." : "Ctrl+."));

  const suggest = useCallback((word: string) => editorRef.current?.suggest(word) ?? Promise.resolve([]), []);

  useEffect(() => subscribeScheme(() => setScheme(renderedScheme())), []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const handle = mountEditor(
      host,
      {
        onWords: setWords,
        onFlags: (count, done) => {
          window.clearTimeout(flagTimer.current);
          // Typing re-checks the edited paragraph; keep the last full result up so the bar does not flicker.
          const apply = () => {
            setFlags(count);
            setChecked(done);
          };
          if (done) apply();
          else flagTimer.current = window.setTimeout(apply, 1200);
        },
        onStatus: (next, message) => {
          statusRef.current = next;
          setStatus(next);
          setError(message ?? "");
        },
        onOpen: setTarget,
      },
      { doc: loadDraft(), strict: loadStrict() },
    );
    editorRef.current = handle;
    return () => {
      editorRef.current = null;
      handle.destroy();
    };
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(noticeTimer.current);
      window.clearTimeout(flagTimer.current);
    },
    [],
  );

  const showNotice = useCallback((text: string, undo = false) => {
    window.clearTimeout(noticeTimer.current);
    noticeId.current += 1;
    setNotice({ id: noticeId.current, text, undo });
    noticeTimer.current = window.setTimeout(() => setNotice(null), undo ? 8000 : 3000);
  }, []);

  const navigate = useCallback(
    async (direction: 1 | -1, review: boolean) => {
      if (statusRef.current === "loading") {
        showNotice("The dictionary is still loading");
        return;
      }
      const found = await editorRef.current?.next(direction, review);
      if (found) return;
      showNotice(review ? "No more misspellings" : "No misspellings found");
      editorRef.current?.focus();
    },
    [showNotice],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "F8" || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      void navigate(event.shiftKey ? -1 : 1, true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  async function onCopy() {
    const text = editorRef.current?.text() ?? "";
    if (!text) {
      showNotice("Nothing to copy yet");
      return;
    }
    const ok = await copyText(text);
    showNotice(ok ? "Copied to clipboard" : "Could not copy. Select the text and copy it by hand.");
  }

  function onSave() {
    const text = editorRef.current?.text() ?? "";
    if (!text) {
      showNotice("Nothing to save yet");
      return;
    }
    saveTextFile(text, fileName.current);
    showNotice(`Saved ${fileName.current}`);
  }

  function onClear() {
    if (!editorRef.current?.text()) {
      editorRef.current?.focus();
      return;
    }
    editorRef.current.clear();
    fileName.current = DEFAULT_FILE;
    showNotice("Text cleared", true);
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await readTextFile(file);
      const hadText = Boolean(editorRef.current?.text());
      editorRef.current?.openFile(text);
      fileName.current = /\.txt$/i.test(file.name) ? file.name : `${file.name}.txt`;
      showNotice(`Opened ${file.name}`, hadText);
    } catch {
      showNotice("Could not read that file");
    }
  }

  function afterAction(current: SuggestionTarget) {
    if (current.review) void navigate(1, true);
    else editorRef.current?.focus();
  }

  function onReplace(suggestion: string) {
    if (!target) return;
    const current = target;
    setTarget(null);
    editorRef.current?.replace(current.from, current.to, current.word, suggestion, !current.review);
    if (current.review) void navigate(1, true);
  }

  function onIgnore() {
    if (!target) return;
    const current = target;
    editorRef.current?.ignore(current.word);
    setTarget(null);
    afterAction(current);
  }

  async function onAdd() {
    if (!target) return;
    const current = target;
    setTarget(null);
    try {
      const saved = await editorRef.current?.addWord(current.word);
      showNotice(
        saved
          ? `Added ${current.word} to your dictionary`
          : "Could not save in this browser. The word will be ignored until you reload.",
      );
    } catch {
      showNotice("Could not add that word");
    }
    afterAction(current);
  }

  const themeLabel = scheme === "dark" ? "Switch to light theme" : "Switch to dark theme";

  return (
    <div className="app">
      <a className="skip" href="#editor">
        Skip to text
      </a>
      <header className="toolbar">
        <div className="brand">
          <img className="brand-icon" src="/icon.png" alt="" width="34" height="34" />
          <div>
            <h1 className="brand-name">Bengali Spell Checker</h1>
            <p className="brand-tagline" lang="bn">
              বাংলা বানান যাচাই
            </p>
          </div>
        </div>
        <div className="actions" role="group" aria-label="Text">
          <button type="button" className="tool" onClick={() => fileRef.current?.click()}>
            <Icon name="open" />
            Open
          </button>
          <button type="button" className="tool" onClick={onSave}>
            <Icon name="save" />
            Save
          </button>
          <button type="button" className="tool" onClick={() => void onCopy()}>
            <Icon name="copy" />
            Copy
          </button>
          <button type="button" className="tool" onClick={onClear}>
            <Icon name="clear" />
            Clear
          </button>
        </div>
        <button
          type="button"
          className="tool icon-only"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={() => {
            toggleScheme();
            setScheme(renderedScheme());
          }}
        >
          <Icon name={scheme === "dark" ? "sun" : "moon"} />
        </button>
      </header>
      {status === "error" ? (
        <div className="banner" role="alert">
          <p>The dictionary could not be loaded. {error}</p>
          <button type="button" className="tool" onClick={() => void editorRef.current?.retry()}>
            Try again
          </button>
        </div>
      ) : null}
      <main id="editor" className="editor-shell" aria-busy={status === "loading"}>
        <p id="editor-help" className="visually-hidden">
          Flagged words are underlined. Press {shortcut} or the context menu key for suggestions, F8 for the next
          misspelling and Shift+F8 for the previous one.
        </p>
        <div ref={hostRef} className="editor-host" />
        <div className="toast-region" role="status">
          {notice ? (
            <div key={notice.id} className="toast">
              <span>{notice.text}</span>
              {notice.undo ? (
                <button
                  type="button"
                  className="toast-action"
                  onClick={() => {
                    setNotice(null);
                    editorRef.current?.undo();
                  }}
                >
                  Undo
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </main>
      <div className="statusbar">
        <span className="stat">
          <span className="count-num">{words}</span> {words === 1 ? "word" : "words"}
        </span>
        {status === "loading" ? (
          <span className="stat loading">
            <span id="load-label">
              Loading dictionary<span className="load-extra">. You can start typing.</span>
            </span>
            <progress aria-labelledby="load-label" />
          </span>
        ) : status === "ready" && flags > 0 ? (
          <span className="stat flagged">
            <span>
              <span className="count-num flag-num">{flags}</span> {flags === 1 ? "misspelling" : "misspellings"}
            </span>
            <button
              type="button"
              className="nav nav-prev"
              aria-label="Previous misspelling"
              title="Previous misspelling (Shift+F8)"
              aria-keyshortcuts="Shift+F8"
              onClick={() => void navigate(-1, true)}
            >
              <Icon name="up" />
            </button>
            <button
              type="button"
              className="nav"
              aria-label="Next misspelling"
              title="Next misspelling (F8)"
              aria-keyshortcuts="F8"
              onClick={() => void navigate(1, true)}
            >
              <Icon name="down" />
            </button>
          </span>
        ) : status === "ready" && words > 0 ? (
          <span className="stat">
            {checked ? (
              <span className="clean">
                <Icon name="check" />
                No misspellings
              </span>
            ) : (
              "Checking…"
            )}
          </span>
        ) : null}
        <label className="strict-toggle" title="Also flag spellings that differ from the Bangla Academy standard">
          <input
            type="checkbox"
            role="switch"
            checked={strict}
            aria-describedby="strict-help"
            onChange={(event) => {
              const next = event.target.checked;
              setStrict(next);
              saveStrict(next);
              editorRef.current?.setStrict(next);
            }}
          />
          <span className="switch-track" aria-hidden="true" />
          <span>Strict</span>
        </label>
        <span id="strict-help" className="visually-hidden">
          Also flags spellings that differ from the Bangla Academy standard.
        </span>
      </div>
      <footer className="footer">
        <p>
          © 2026 habibium · v{__CHECKER_VERSION__} ·{" "}
          <a
            href="https://github.com/habibium/bengali-spell-checker/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
          >
            GPL-3.0
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          {" · "}
          <a href="https://github.com/habibium/bengali-spell-checker" target="_blank" rel="noopener noreferrer">
            GitHub
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          {" · "}
          Dictionary: Jacob Thomas bn_BD, Wikipedia (CC BY-SA 4.0), Wikidata (CC0)
        </p>
      </footer>
      <input
        ref={fileRef}
        id="open-file"
        className="visually-hidden"
        type="file"
        accept=".txt,text/plain"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void onFile(event)}
      />
      <Suggestions
        target={target}
        suggest={suggest}
        onClose={() => setTarget(null)}
        onReplace={onReplace}
        onIgnore={onIgnore}
        onAdd={() => void onAdd()}
        onFocusEditor={() => editorRef.current?.focus()}
      />
    </div>
  );
}
