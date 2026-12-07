import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { copyText } from "./copy.ts";
import { Suggestions } from "./editor/Suggestions.tsx";
import { mountEditor, type EditorHandle, type SuggestionTarget } from "./editor/mount.ts";
import { readTextFile } from "./files.ts";
import { renderedScheme, subscribeScheme, toggleScheme, type Scheme } from "./theme.ts";

export function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const noticeTimer = useRef(0);
  const [words, setWords] = useState(0);
  const [flags, setFlags] = useState(0);
  const [strict, setStrict] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [target, setTarget] = useState<SuggestionTarget | null>(null);
  const [notice, setNotice] = useState("");
  const [scheme, setScheme] = useState<Scheme>(() => renderedScheme());
  const [shortcut] = useState(() => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘." : "Ctrl+."));

  const suggest = useCallback((word: string) => editorRef.current?.suggest(word) ?? Promise.resolve([]), []);

  useEffect(() => subscribeScheme(() => setScheme(renderedScheme())), []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const handle = mountEditor(host, {
      onWords: setWords,
      onFlags: setFlags,
      onStatus: (next, message) => {
        setStatus(next);
        setError(message ?? "");
      },
      onOpen: setTarget,
    });
    editorRef.current = handle;
    return () => {
      editorRef.current = null;
      handle.destroy();
    };
  }, []);

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  function showNotice(text: string) {
    window.clearTimeout(noticeTimer.current);
    setNotice("");
    requestAnimationFrame(() => setNotice(text));
    noticeTimer.current = window.setTimeout(() => setNotice(""), 2000);
  }

  async function onCopy() {
    const ok = await copyText(editorRef.current?.text() ?? "");
    showNotice(ok ? "Copied" : "Copy failed");
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      editorRef.current?.openFile(await readTextFile(file));
    } catch {
      showNotice("Could not read that file");
    }
  }

  function onReplace(suggestion: string) {
    if (!target) return;
    const current = target;
    setTarget(null);
    editorRef.current?.replace(current.from, current.to, current.word, suggestion);
  }

  function onIgnore() {
    if (!target) return;
    editorRef.current?.ignore(target.word);
    setTarget(null);
    editorRef.current?.focus();
  }

  async function onAdd() {
    if (!target) return;
    const word = target.word;
    setTarget(null);
    try {
      const saved = await editorRef.current?.addWord(word);
      showNotice(
        saved
          ? "Added to dictionary"
          : "Could not save in this browser. The word will be ignored until you reload.",
      );
    } catch {
      showNotice("Could not add that word");
    }
    editorRef.current?.focus();
  }

  return (
    <div className="app">
      <a className="skip" href="#editor">
        Skip to text
      </a>
      <header className="toolbar">
        <h1 className="brand">
          <img className="brand-icon" src="/icon.png" alt="" width="34" height="34" />
          Bengali Spell Checker
        </h1>
        <p className="counts">
          <span>
            <span className="count-num">{words}</span> {words === 1 ? "word" : "words"}
          </span>
          <span>
            <span className="count-num">{flags}</span> {flags === 1 ? "misspelling" : "misspellings"}
          </span>
        </p>
        <label className="strict-toggle">
          <input
            type="checkbox"
            role="switch"
            checked={strict}
            aria-describedby="strict-help"
            onChange={(event) => {
              const next = event.target.checked;
              setStrict(next);
              editorRef.current?.setStrict(next);
            }}
          />
          <span className="switch-track" aria-hidden="true" />
          <span>Strict</span>
        </label>
        <span id="strict-help" className="visually-hidden">
          Flags spellings that are not the Bangla Academy form.
        </span>
        <button type="button" className="tool" onClick={() => fileRef.current?.click()}>
          Open
        </button>
        <button type="button" className="tool" onClick={() => void onCopy()}>
          Copy
        </button>
        <button type="button" className="tool" onClick={() => editorRef.current?.clear()}>
          Clear
        </button>
        <button
          type="button"
          className="tool"
          onClick={() => {
            toggleScheme();
            setScheme(renderedScheme());
          }}
        >
          {scheme === "dark" ? "Light theme" : "Dark theme"}
        </button>
        {status === "loading" ? (
          <span className="loading">
            <span id="load-label">Loading dictionary</span>
            <progress aria-labelledby="load-label" />
          </span>
        ) : null}
        <p className="notice" role="status">
          {notice}
        </p>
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
          Flagged words are underlined. Press {shortcut} or the context menu key for suggestions.
        </p>
        <div ref={hostRef} className="editor-host" />
      </main>
      <footer className="footer">
        <p>
          © 2026 habibium · Bengali Spell Checker · v{__CHECKER_VERSION__} ·{" "}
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
        </p>
        <p>Jacob Thomas bn_BD dictionary, Wikipedia (CC BY-SA 4.0), Wikidata (CC0).</p>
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
