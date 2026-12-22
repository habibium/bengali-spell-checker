import type { Section, Settings, SettingsPatch, TabInfo } from "../shared/protocol.ts";
import { normalize } from "../shared/text.ts";
import type { Flag } from "../worker/messages.ts";
import { Engine } from "./engine.ts";
import { REPOSITORY, STRINGS } from "./i18n.ts";
import { applyReplacement, groupIssues, outsideBody, snippetOf, targetOf, textsOf, type Group, type Issue } from "./model.ts";
import { server } from "./server.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const summary = $("summary");
const status = $("status");
const list = $("issues");
const check = $<HTMLButtonElement>("check");
const strict = $<HTMLInputElement>("strict");
const wordInput = $<HTMLInputElement>("word");

type Phase = "loading" | "reading" | "ready" | "engineFailed" | "readFailed";

let phase: Phase = "loading";
let settings: Settings = { strict: true, lang: "bn", words: [] };
let tabs: TabInfo[] = [];
let sections: Section[] = [];
let flags: Flag[][] = [];
let groups: Group[] = [];
const ignored = new Set<string>();
/** The open item: its word, which occurrence is shown, and the suggestion picked in it. */
let open: { key: string; index: number; choice: string | null } | null = null;
let engine: Engine | null = null;
let busy = false;

const t = () => STRINGS[settings.lang];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function button(label: string, onclick: () => unknown, className = ""): HTMLButtonElement {
  const node = el("button", { type: "button", className, textContent: label });
  node.addEventListener("click", () => {
    if (!busy) void onclick();
  });
  return node;
}

function say(message: string, failed = false): void {
  status.textContent = message;
  status.classList.toggle("failed", failed);
}

/** One document action at a time. Buttons stay focusable, so the keyboard position is kept. */
async function exclusive(action: () => Promise<void>): Promise<void> {
  if (busy) return;
  setBusy(true);
  try {
    await action();
  } finally {
    setBusy(false);
  }
}

function setBusy(value: boolean): void {
  busy = value;
  document.body.setAttribute("aria-busy", String(value));
  for (const node of document.querySelectorAll("main button")) node.setAttribute("aria-disabled", String(value));
}

async function start(): Promise<void> {
  phase = "loading";
  renderSummary();
  let loading: Promise<void> = Promise.resolve();
  if (!engine) {
    const next = new Engine($("worker").textContent ?? "");
    loading = next.load(server).then(
      () => {
        engine = next;
      },
      (error: unknown) => {
        next.stop();
        throw error;
      },
    );
  }
  const reading = server.openDocument().then((opening) => {
    settings = opening.settings;
    tabs = opening.tabs;
    translate();
    return readAll();
  });
  const [loaded, read] = await Promise.allSettled([loading, reading]);
  await finish(loaded.status === "rejected" ? "engineFailed" : read.status === "rejected" ? "readFailed" : "ready");
}

async function rescan(): Promise<void> {
  if (!engine) return start();
  phase = "reading";
  renderSummary();
  let result: Phase = "ready";
  try {
    tabs = (await server.openDocument()).tabs;
    await readAll();
  } catch {
    result = "readFailed";
  }
  await finish(result);
}

async function readAll(): Promise<void> {
  sections = (await Promise.all(tabs.map((tab) => server.readTab(tab.id)))).flat();
}

async function finish(result: Phase): Promise<void> {
  phase = result;
  if (result !== "ready") {
    sections = [];
    flags = [];
  }
  await recheck();
}

/** Runs the engine again over the text already read. */
async function recheck(): Promise<void> {
  if (engine && phase === "ready") {
    try {
      flags = await engine.check(textsOf(sections), settings.strict);
    } catch {
      phase = "engineFailed";
      flags = [];
    }
  }
  regroup();
}

function regroup(): void {
  groups = groupIssues(sections, flags, new Set([...ignored, ...settings.words.map(normalize)]));
  if (open && !groups.some((group) => group.key === open?.key)) open = null;
  render();
}

function render(): void {
  renderSummary();
  list.replaceChildren(...groups.map(renderGroup));
  setBusy(busy);
}

function renderSummary(): void {
  const strings = t();
  const total = groups.reduce((sum, group) => sum + group.issues.length, 0);
  summary.textContent = {
    loading: strings.loading,
    reading: strings.reading,
    engineFailed: strings.engineFailed,
    readFailed: strings.readFailed,
    ready: total > 0 ? strings.count(total) : sections.some((s) => s.nodes.length > 0) ? strings.countNone : strings.noBengali,
  }[phase];
  check.hidden = phase === "loading" || phase === "reading";
  check.textContent = phase === "ready" ? strings.checkAgain : strings.tryAgain;
}

function renderGroup(group: Group, index: number): HTMLElement {
  const strings = t();
  const expanded = open?.key === group.key;
  const toggle = button("", () => toggleGroup(group), "issue");
  toggle.dataset.key = group.key;
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.append(el("span", { className: "word", lang: "bn", textContent: group.word }));
  if (group.kind === "variant") toggle.append(el("span", { className: "tag", textContent: strings.variantTag }));
  if (group.issues.length > 1) {
    toggle.append(el("span", { className: "times", textContent: `×${strings.number(group.issues.length)}` }));
  }
  const item = el("li", { className: group.kind }, el("h2", {}, toggle));
  if (expanded) {
    const panel = renderPanel(group);
    panel.id = `panel-${index}`;
    toggle.setAttribute("aria-controls", panel.id);
    item.append(panel);
  }
  return item;
}

function renderPanel(group: Group): HTMLElement {
  const strings = t();
  const position = Math.min(open?.index ?? 0, group.issues.length - 1);
  const issue = group.issues[position];
  const snippet = snippetOf(issue);
  const panel = el("div", { className: "panel" });
  panel.append(
    el("p", { className: "snippet", lang: "bn" }, snippet.before, el("strong", { textContent: snippet.word }), snippet.after),
  );
  const where = whereabouts(issue);
  if (where) panel.append(el("p", { className: "help", textContent: where }));
  if (group.kind === "variant") panel.append(el("p", { className: "help", textContent: strings.variantNote }));

  if (group.issues.length > 1) {
    const step = (by: number) => async () => {
      if (!open) return;
      open.index = (position + by + group.issues.length) % group.issues.length;
      render();
      focusIn(by < 0 ? ".previous" : ".next");
      await show(group.issues[open.index]);
    };
    panel.append(
      el(
        "div",
        { className: "buttons" },
        button(strings.previous, step(-1), "previous"),
        button(strings.next, step(1), "next"),
        el("span", { className: "help", textContent: strings.place(position + 1, group.issues.length) }),
      ),
    );
  }
  panel.append(el("div", { className: "buttons" }, button(strings.show, () => show(issue))));

  const suggestions = el("div", { textContent: strings.lookingUp });
  panel.append(suggestions);
  void suggest(group).then((words) => {
    if (suggestions.isConnected) suggestions.replaceWith(renderSuggestions(group, issue, words));
    setBusy(busy);
  });

  panel.append(
    el(
      "div",
      { className: "buttons" },
      button(strings.ignore, () => ignore(group)),
      button(strings.addWord, () => exclusive(() => addWord(group.word, true))),
    ),
  );
  return panel;
}

const suggestionCache = new Map<string, Promise<string[]>>();

function suggest(group: Group): Promise<string[]> {
  const key = `${settings.strict}:${group.key}`;
  let found = suggestionCache.get(key);
  if (!found) {
    found = engine?.suggest(group.word, settings.strict).catch(() => []) ?? Promise.resolve([]);
    suggestionCache.set(key, found);
  }
  return found;
}

function renderSuggestions(group: Group, issue: Issue, words: string[]): HTMLElement {
  const strings = t();
  if (words.length === 0) return el("p", { textContent: strings.noSuggestions });
  if (open && (!open.choice || !words.includes(open.choice))) open.choice = words[0];
  const choices = el("div");
  choices.setAttribute("role", "radiogroup");
  choices.setAttribute("aria-label", strings.suggestionsFor(group.word));
  for (const word of words) {
    const radio = el("input", { type: "radio", name: "suggestion", value: word, checked: word === open?.choice });
    radio.addEventListener("change", () => {
      if (open) open.choice = word;
    });
    choices.append(el("label", { className: "suggestion", lang: "bn" }, radio, word));
  }
  const buttons = el(
    "div",
    { className: "buttons" },
    button(strings.replace, () => replace(group, [issue]), "action"),
  );
  if (group.issues.length > 1) {
    buttons.append(button(strings.replaceAll(group.issues.length), () => replace(group, group.issues), "all"));
  }
  return el("div", { className: "panel-suggestions" }, choices, buttons);
}

function whereabouts(issue: Issue): string {
  const outside = outsideBody(issue);
  const tab = tabs.length > 1 ? tabs.find(({ id }) => id === issue.section.tab)?.title : undefined;
  return [tab, outside && t().sections[outside]].filter(Boolean).join(" · ");
}

function toggleGroup(group: Group): void {
  open = open?.key === group.key ? null : { key: group.key, index: 0, choice: null };
  say("");
  render();
  focusGroup(group.key);
}

const toggles = () => [...list.querySelectorAll<HTMLButtonElement>(".issue")];

function focusGroup(key: string): void {
  toggles().find((node) => node.dataset.key === key)?.focus();
}

const focusIn = (selector: string) => list.querySelector<HTMLElement>(selector)?.focus();

/** After a word is dealt with, opens the one that took its place in the list. */
function advance(position: number): void {
  const next = groups[Math.min(position, groups.length - 1)];
  if (!next) {
    summary.focus();
    return;
  }
  open = { key: next.key, index: 0, choice: null };
  render();
  focusGroup(next.key);
}

const positionOf = (group: Group) => groups.findIndex(({ key }) => key === group.key);

function show(issue: Issue): Promise<void> {
  return exclusive(async () => {
    let outcome;
    try {
      outcome = await server.selectWord(targetOf(issue));
    } catch {
      say(t().showFailed, true);
      return;
    }
    if (outcome === "done") say(t().shown(issue.word));
    else {
      const key = normalize(issue.word);
      await rescan();
      if (phase === "ready") say(t().stale);
      focusGroup(key);
    }
  });
}

function replace(group: Group, issues: Issue[]): Promise<void> {
  return exclusive(async () => {
    const replacement = open?.choice;
    if (!replacement) return;
    const position = positionOf(group);
    const occurrence = open?.index ?? 0;
    say(t().replacing);
    let result;
    try {
      result = await server.replaceWords(issues.map(targetOf), replacement);
    } catch {
      // The script may have stopped halfway, so nothing scanned earlier can be trusted.
      await rescan();
      say(t().replaceFailed, true);
      focusGroup(group.key);
      return;
    }
    const done = issues.filter((_, index) => result.outcomes[index] === "done");
    if (result.changed) await rescan();
    else {
      applyReplacement(sections, done, replacement, result.prints);
      await recheck();
    }
    const missed = issues.length - done.length;
    if (done.length === 0) say(t().stale);
    else {
      const message =
        issues.length > 1 ? t().replacedAll(done.length, group.word, replacement) : t().replaced(issues[0].word, replacement);
      say(missed > 0 ? `${message} ${t().skipped(missed)}` : message);
    }
    if (phase !== "ready") return;
    const rest = groups.find(({ key }) => key === group.key);
    if (rest && open) {
      open.index = Math.min(occurrence, rest.issues.length - 1);
      render();
      focusGroup(rest.key);
    } else advance(position);
  });
}

function ignore(group: Group): void {
  const position = positionOf(group);
  ignored.add(group.key);
  regroup();
  say(t().ignored(group.word));
  advance(position);
}

async function save(patch: SettingsPatch): Promise<boolean> {
  try {
    // Only the word list can have changed elsewhere. The switches show what was picked here last.
    settings = { ...settings, words: (await server.saveSettings(patch)).words };
    return true;
  } catch {
    say(t().saveFailed, true);
    return false;
  } finally {
    translate();
  }
}

async function addWord(word: string, fromList = false): Promise<void> {
  const position = groups.findIndex(({ key }) => key === normalize(word));
  if (!(await save({ addWord: word }))) return;
  regroup();
  say(t().wordAdded(word));
  if (fromList) advance(position);
}

function translate(): void {
  const strings = t();
  document.documentElement.lang = settings.lang;
  for (const node of document.querySelectorAll<HTMLElement>("[data-text]")) {
    node.textContent = strings[node.dataset.text as "strict"];
  }
  wordInput.placeholder = strings.newWord;
  wordInput.setAttribute("aria-label", strings.newWord);
  $<HTMLAnchorElement>("source").href = REPOSITORY;
  strict.checked = settings.strict;
  for (const radio of document.querySelectorAll<HTMLInputElement>("[name=lang]")) radio.checked = radio.value === settings.lang;
  $("no-words").hidden = settings.words.length > 0;
  $("words").replaceChildren(
    ...settings.words.map((word) => {
      const remove = el("button", { type: "button", textContent: strings.removeButton });
      remove.setAttribute("aria-label", strings.remove(word));
      remove.addEventListener("click", () =>
        exclusive(async () => {
          if (!(await save({ removeWord: word }))) return;
          regroup();
          say(t().wordRemoved(word));
          $("dictionary").focus();
        }),
      );
      return el("li", { className: "row" }, el("span", { lang: "bn", textContent: word }), remove);
    }),
  );
}

check.addEventListener("click", () => {
  void exclusive(async () => {
    say("");
    await rescan();
  });
});

strict.addEventListener("change", () => {
  settings.strict = strict.checked;
  void save({ strict: settings.strict });
  void recheck();
});

for (const radio of document.querySelectorAll<HTMLInputElement>("[name=lang]")) {
  radio.addEventListener("change", () => {
    settings.lang = radio.value === "en" ? "en" : "bn";
    say("");
    translate();
    render();
    void save({ lang: settings.lang });
  });
}

$<HTMLFormElement>("word-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const word = wordInput.value.trim();
  if (!word) return;
  void exclusive(async () => {
    await addWord(word);
    wordInput.value = "";
  });
});

translate();
void exclusive(start);
