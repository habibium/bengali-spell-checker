export type CountEvent = "view" | "editor" | "install";

export interface Counted {
  event: CountEvent;
  path: string;
  target: string;
  from: string;
  /** Hostname only, never the full address. */
  referrer: string;
}

export const INSTALL_HOSTS: Record<string, string> = {
  "chromewebstore.google.com": "chrome",
  "microsoftedge.microsoft.com": "edge",
  "addons.mozilla.org": "firefox",
  "marketplace.visualstudio.com": "vscode",
  "open-vsx.org": "openvsx",
};
