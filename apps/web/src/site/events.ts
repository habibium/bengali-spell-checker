export type CountEvent = "view" | "editor" | "install";

export interface Counted {
  event: CountEvent;
  path: string;
  target: string;
  from: string;
  /** Hostname only, never the full address. */
  referrer: string;
  title: string;
  screen: string;
  language: string;
}

/** The editor installed as an app from the browser. */
export const APP_TARGET = "app";

export const INSTALL_HOSTS: Record<string, string> = {
  "chromewebstore.google.com": "chrome",
  "microsoftedge.microsoft.com": "edge",
  "addons.mozilla.org": "firefox",
  "marketplace.visualstudio.com": "vscode",
  "open-vsx.org": "openvsx",
};
