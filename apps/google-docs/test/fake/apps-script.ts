import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import type { FakeDocument } from "./document.ts";

const DIST = new URL("../../dist/", import.meta.url).pathname;

export interface MenuItem {
  caption: string;
  run: string;
}

/** Runs the built Code.js the way Apps Script does: plain top-level functions and service globals. */
export class AppsScript {
  readonly properties = new Map<string, string>();
  menu: MenuItem[] = [];
  sidebar: { html: string; title: string } | null = null;
  private readonly context: object;

  constructor(document: FakeDocument) {
    const menu = {
      addItem: (caption: string, run: string) => {
        this.menu.push({ caption, run });
        return menu;
      },
      addToUi: () => undefined,
    };
    const ui = {
      createAddonMenu: () => {
        this.menu = [];
        return menu;
      },
      showSidebar: (page: { getContent(): string; title: string }) => {
        this.sidebar = { html: page.getContent(), title: page.title };
      },
    };
    const userProperties = {
      getProperties: () => Object.fromEntries(this.properties),
      getKeys: () => [...this.properties.keys()],
      setProperty: (key: string, value: string) => this.setProperty(key, value),
      setProperties: (all: Record<string, string>) => {
        for (const [key, value] of Object.entries(all)) this.setProperty(key, value);
      },
      deleteProperty: (key: string) => this.properties.delete(key),
    };
    this.context = createContext({
      DocumentApp: document.service(ui),
      HtmlService: {
        createHtmlOutputFromFile: (name: string) => {
          if (!/^\w+$/.test(name)) throw new Error(`Exception: No HTML file named ${name} was found.`);
          const output = {
            title: "",
            getContent: () => readFileSync(join(DIST, `${name}.html`), "utf8"),
            setTitle: (title: string) => Object.assign(output, { title }),
          };
          return output;
        },
      },
      PropertiesService: { getUserProperties: () => userProperties },
      LockService: { getUserLock: () => ({ waitLock: () => undefined, releaseLock: () => undefined }) },
      ScriptApp: { AuthMode: { NONE: "NONE", LIMITED: "LIMITED", FULL: "FULL" } },
    });
    runInContext(readFileSync(join(DIST, "Code.js"), "utf8"), this.context);
  }

  /** Calls a function like google.script.run: values are copied, and only plain data may cross. */
  run(name: string, ...args: unknown[]): unknown {
    if (name.endsWith("_")) throw new Error(`${name} is private`);
    const target = (this.context as Record<string, unknown>)[name];
    if (typeof target !== "function") throw new Error(`Script function not found: ${name}`);
    // The JSON round trip moves objects out of the script's realm, as the network would.
    return JSON.parse(JSON.stringify(transfer(target(...args.map(transfer)))));
  }

  private setProperty(key: string, value: string): void {
    if (Buffer.byteLength(value) > 9 * 1024) throw new Error("Exception: Argument too large: value");
    this.properties.set(key, value);
  }
}

/** https://developers.google.com/apps-script/guides/html/communication#parameters_and_return_values */
export function transfer(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (["string", "number", "boolean"].includes(typeof value)) return value;
  if (Array.isArray(value)) return value.map(transfer);
  if (Object.prototype.toString.call(value) === "[object Object]") {
    return Object.fromEntries(
      Object.entries(value as object)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, transfer(item)]),
    );
  }
  throw new Error(`google.script.run cannot carry ${Object.prototype.toString.call(value)}`);
}
