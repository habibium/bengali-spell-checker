import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { copyText } from "./copy.ts";
import { Suggestions } from "./editor/Suggestions.tsx";
import { mountEditor, type EditorHandle, type SuggestionTarget } from "./editor/mount.ts";
import { readTextFile, saveTextFile } from "./files.ts";
import { Icon } from "./icons.tsx";
import type { EditorStrings } from "./editor/strings.ts";
import { loadDraft, loadStrict, saveStrict } from "./prefs.ts";
import { renderedScheme, subscribeScheme, toggleScheme, type Scheme } from "./theme.ts";
import { InstallRequest, useInstallWay } from "./editor/InstallRequest.tsx";
import { install } from "./site/install.ts";
import { countEditor } from "./site/count.ts";
import { saveForOffline } from "./site/offline.ts";

interface Notice {
  id: number;
  text: string;
  undo?: boolean;
}

export function App({ strings: t }: { strings: EditorStrings }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileName = useRef(t.defaultFile);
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
          if (next === "ready") {
            countEditor();
            void saveForOffline();
          }
          statusRef.current = next;
          setStatus(next);
          setError(message ?? "");
        },
        onOpen: setTarget,
        onDraft: (kept) => {
          if (!kept) showNotice(t.draftTooLong, false, 10_000);
        },
      },
      { doc: loadDraft(), strict: loadStrict(), strings: t },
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

  const showNotice = useCallback((text: string, undo = false, duration = undo ? 8000 : 3000) => {
    window.clearTimeout(noticeTimer.current);
    noticeId.current += 1;
    setNotice({ id: noticeId.current, text, undo });
    noticeTimer.current = window.setTimeout(() => setNotice(null), duration);
  }, []);

  const navigate = useCallback(
    async (direction: 1 | -1, review: boolean) => {
      if (statusRef.current === "loading") {
        showNotice(t.stillLoading);
        return;
      }
      const found = await editorRef.current?.next(direction, review);
      if (found) return;
      showNotice(review ? t.noMore : t.noneFound);
      editorRef.current?.focus();
    },
    [showNotice, t],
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
      showNotice(t.nothingToCopy);
      return;
    }
    const ok = await copyText(text);
    showNotice(ok ? t.copied : t.copyFailed);
  }

  function onSave() {
    const text = editorRef.current?.text() ?? "";
    if (!text) {
      showNotice(t.nothingToSave);
      return;
    }
    saveTextFile(text, fileName.current);
    showNotice(t.saved(fileName.current));
  }

  function onClear() {
    if (!editorRef.current || editorRef.current.isEmpty()) {
      editorRef.current?.focus();
      return;
    }
    editorRef.current.clear();
    fileName.current = t.defaultFile;
    showNotice(t.cleared, true);
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await readTextFile(file);
      const hadText = editorRef.current ? !editorRef.current.isEmpty() : false;
      editorRef.current?.openFile(text);
      fileName.current = /\.txt$/i.test(file.name) ? file.name : `${file.name}.txt`;
      showNotice(t.opened(file.name), hadText);
    } catch {
      showNotice(t.readFailed);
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
      showNotice(saved ? t.added(current.word) : t.addNotSaved);
    } catch {
      showNotice(t.addFailed);
    }
    afterAction(current);
  }


  const installWay = useInstallWay();
  const themeLabel = scheme === "dark" ? t.toLight : t.toDark;
  const external = { target: "_blank", rel: "noopener noreferrer" } as const;

  return (
    <div className="app" lang={t.lang}>
      <a className="skip" href="#editor">
        {t.skip}
      </a>
      <header className="toolbar">
        <a className="brand" href={t.homeHref} title={t.home}>
          <img className="brand-icon" src="/icon.png" alt="" width="28" height="28" />
          <span className="brand-text">
            <span className="brand-name">{t.name}</span>
            <span className="brand-tagline" lang={t.taglineLang}>
              {t.tagline}
            </span>
          </span>
          <span className="visually-hidden">: {t.home}</span>
        </a>
        <div className="actions" role="group" aria-label={t.toolsLabel}>
          <button type="button" className="tool" title={t.openTitle} onClick={() => fileRef.current?.click()}>
            <Icon name="open" />
            {t.open}
          </button>
          <button type="button" className="tool" title={t.saveTitle} onClick={onSave}>
            <Icon name="save" />
            {t.save}
          </button>
          <button type="button" className="tool" title={t.copyTitle} onClick={() => void onCopy()}>
            <Icon name="copy" />
            {t.copy}
          </button>
          <button type="button" className="tool" title={t.clearTitle} onClick={onClear}>
            <Icon name="clear" />
            {t.clear}
          </button>
        </div>
        <a className="tool lang-switch" href={t.switchHref} hrefLang={t.taglineLang} lang={t.taglineLang}>
          {t.switchLabel}
        </a>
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
          <p>
            {t.loadFailed} {error}
          </p>
          <button type="button" className="tool" onClick={() => void editorRef.current?.retry()}>
            {t.retry}
          </button>
        </div>
      ) : null}
      <main id="editor" className="editor-shell" aria-busy={status === "loading"}>
        <p id="editor-help" className="visually-hidden">
          {t.help(shortcut)}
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
                  {t.undo}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </main>
      {status === "ready" ? <InstallRequest strings={t} /> : null}
      <div className="statusbar">
        <span className="stat">{t.words(words)}</span>
        {status === "loading" ? (
          <span className="stat loading">
            <span id="load-label">
              {t.loading}
              <span className="load-extra">{t.loadingExtra}</span>
            </span>
            <progress aria-labelledby="load-label" />
          </span>
        ) : status === "ready" && flags > 0 ? (
          <span className="stat flagged">
            <span className="flag-num">{t.misspellings(flags)}</span>
            <button
              type="button"
              className="nav nav-prev"
              aria-label={t.previous}
              title={`${t.previous} (Shift+F8)`}
              aria-keyshortcuts="Shift+F8"
              onClick={() => void navigate(-1, true)}
            >
              <Icon name="up" />
            </button>
            <button
              type="button"
              className="nav"
              aria-label={t.next}
              title={`${t.next} (F8)`}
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
                {t.clean}
              </span>
            ) : (
              t.checking
            )}
          </span>
        ) : null}
        <label className="strict-toggle" title={t.strictTitle}>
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
          <span>{t.strict}</span>
        </label>
        <span id="strict-help" className="visually-hidden">
          {t.strictHelp}
        </span>
      </div>
      <footer className="footer">
        <p>
          © 2026 habibium · v{__CHECKER_VERSION__} ·{" "}
          <a href="https://github.com/habibium/bengali-spell-checker/blob/main/LICENSE" {...external}>
            {t.license}
            <span className="visually-hidden">{t.newTab}</span>
          </a>
          {" · "}
          <a href="https://github.com/habibium/bengali-spell-checker" {...external}>
            GitHub
            <span className="visually-hidden">{t.newTab}</span>
          </a>
          {" · "}
          {t.dictionaryCredit}
          {" · "}
          <button type="button" className="footer-link" popoverTarget="editor-about">
            {t.about}
          </button>
          {installWay === "button" ? (
            <>
              {" · "}
              <button type="button" className="footer-link" onClick={() => void install()}>
                {t.installTitle}
              </button>
            </>
          ) : null}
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
        strings={t}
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
