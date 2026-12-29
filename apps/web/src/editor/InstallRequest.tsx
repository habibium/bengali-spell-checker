import { useEffect, useState, useSyncExternalStore } from "react";
import { hasRefused, install, installWay, onInstallChange, refuse } from "../site/install.ts";
import type { EditorStrings } from "./strings.ts";

export function useInstallWay() {
  return useSyncExternalStore(onInstallChange, installWay);
}

/** Asks once to install the editor, after its offline copy is saved. */
export function InstallRequest({ strings: t }: { strings: EditorStrings }) {
  const way = useInstallWay();
  const [saved, setSaved] = useState(false);
  const [closed, setClosed] = useState(hasRefused);

  useEffect(() => {
    void navigator.serviceWorker?.ready.then(() => setSaved(true));
  }, []);

  if (!way || !saved || closed) return null;

  const close = () => {
    refuse();
    setClosed(true);
  };

  return (
    <section className="install" aria-label={t.installTitle}>
      <p>
        <strong>{t.worksOffline}</strong> {t.installHow[way]}
      </p>
      <div className="install-actions">
        {way === "button" ? (
          <button
            type="button"
            className="tool install-yes"
            onClick={() => void install().then((accepted) => accepted || close())}
          >
            {t.install}
          </button>
        ) : null}
        <button type="button" className="tool" onClick={close}>
          {way === "button" ? t.installLater : t.installGotIt}
        </button>
      </div>
    </section>
  );
}
