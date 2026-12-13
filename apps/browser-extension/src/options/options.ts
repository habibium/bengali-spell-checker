import { STRINGS, type Strings } from "../shared/i18n.ts";
import { addWord, changedSettings, readSettings, removeWord, writeSettings, type Settings } from "../shared/settings.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const form = $<HTMLFormElement>("add-form");
const input = $<HTMLInputElement>("new-word");
const words = $<HTMLUListElement>("words");
const sites = $<HTMLUListElement>("sites");

let settings: Settings;
let strings: Strings;

function item(label: string, action: string, run: () => void, lang?: string): HTMLLIElement {
  const li = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = label;
  if (lang) text.lang = lang;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary";
  button.textContent = action;
  button.addEventListener("click", run);
  li.append(text, button);
  return li;
}

function render(): void {
  strings = STRINGS[settings.lang];
  document.documentElement.lang = strings.lang;
  document.title = `${strings.settingsTitle} · ${strings.name}`;
  for (const element of document.querySelectorAll<HTMLElement>("[data-text]")) {
    const value = strings[element.dataset.text as keyof Strings];
    if (typeof value === "string") element.textContent = value;
  }
  input.placeholder = strings.newWord;
  input.setAttribute("aria-label", strings.newWord);
  words.replaceChildren(
    ...[...settings.words]
      .sort((a, b) => a.localeCompare(b, "bn"))
      .map((word) => {
        const li = item(word, strings.removeButton, () => void writeSettings({ words: removeWord(settings.words, word) }), "bn");
        li.querySelector("button")?.setAttribute("aria-label", strings.remove(word));
        return li;
      }),
  );
  $("no-words").hidden = settings.words.length > 0;
  sites.replaceChildren(
    ...settings.disabled.map((site) => {
      const li = item(site, strings.turnOnButton, () =>
        void writeSettings({ disabled: settings.disabled.filter((entry) => entry !== site) }),
      );
      li.querySelector("button")?.setAttribute("aria-label", strings.turnOn(site));
      return li;
    }),
  );
  $("no-sites").hidden = settings.disabled.length > 0;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const word = input.value.trim();
  if (!word) return;
  void writeSettings({ words: addWord(settings.words, word) }).then(() => {
    input.value = "";
    input.focus();
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  const changed = changedSettings(changes, area);
  if (!changed) return;
  settings = { ...settings, ...changed };
  render();
});

void readSettings().then((value) => {
  settings = value;
  render();
});
