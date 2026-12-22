import assert from "node:assert/strict";
import { test } from "node:test";
import { groupIssues, targetOf, type Issue } from "../src/client/model.ts";
import type { Opening, Outcome, Replaced, Section } from "../src/shared/protocol.ts";
import { AppsScript } from "./fake/apps-script.ts";
import {
  contents,
  equation,
  FakeDocument,
  footnote,
  image,
  li,
  p,
  suggestedFootnote,
  table,
  type Node,
  type TextRun,
} from "./fake/document.ts";

const WRONG = "বাংলাদেস";
const RIGHT = "বাংলাদেশ";

function read(script: AppsScript): Section[] {
  const { tabs } = script.run("openDocument") as Opening;
  return tabs.flatMap((tab) => script.run("readTab", tab.id) as Section[]);
}

/** Every `word` in the scanned text, as the sidebar would find it. */
function find(sections: Section[], word: string): Issue[] {
  const flags = sections.flatMap((section) =>
    section.nodes.map(({ text }) => [...text.matchAll(new RegExp(word, "g"))].map(({ index }) => ({ start: index, word, kind: "error" as const }))),
  );
  return groupIssues(sections, flags, new Set()).flatMap((group) => group.issues);
}

const replace = (script: AppsScript, issues: Issue[], to = RIGHT) => script.run("replaceWords", issues.map(targetOf), to) as Replaced;
const runs = (node: Node) => (node as TextRun).runs();

test("reads the body, tables, lists, headers, footers, footnotes and every tab", () => {
  const nested = table([p("ভেতরের ঘর")]);
  const doc = new FakeDocument(
    {
      title: "প্রথম",
      header: [p("উপরের লেখা")],
      footer: [p("নিচের লেখা")],
      body: [
        p("প্রথম ", image(), "অনুচ্ছেদ", footnote("পাদটীকা এক"), suggestedFootnote()),
        li("তালিকা"),
        table(["ঘর এক", "cell"], [nested, "ঘর দুই"]),
        contents("সূচিপত্র"),
        p(equation("সমীকরণ")),
        p("English only"),
        p(),
      ],
      children: [{ title: "ভেতরের", body: [p("উপট্যাব")] }],
    },
    { title: "শেষ", body: [p("শেষ ট্যাব")] },
  );
  const script = new AppsScript(doc);
  assert.deepEqual((script.run("openDocument") as Opening).tabs.map((tab) => tab.title), ["প্রথম", "ভেতরের", "শেষ"]);
  const texts = read(script).map((section) => [section.kind, section.nodes.map((node) => node.text)]);
  assert.deepEqual(texts, [
    ["body", ["প্রথম ", "অনুচ্ছেদ", "তালিকা", "ঘর এক", "ভেতরের ঘর", "ঘর দুই"]],
    ["header", ["উপরের লেখা"]],
    ["footer", ["নিচের লেখা"]],
    ["footnotes", ["পাদটীকা এক"]],
    ["body", ["উপট্যাব"]],
    ["body", ["শেষ ট্যাব"]],
  ]);
});

for (const inserted of ["previous", "plain"] as const) {
  test(`keeps formatting when Docs gives inserted text ${inserted} formatting`, () => {
    const link = { LINK_URL: "https://example.com", FOREGROUND_COLOR: "#1155cc", UNDERLINE: true };
    const doc = new FakeDocument({
      body: [
        p({ text: "আমার ", ITALIC: true }, { text: WRONG, BOLD: true, ...link }, " সুন্দর"),
        p({ text: "বাংলা", BOLD: true }, { text: "দেস", ITALIC: true }, " আছে"),
        p("ক", { text: "গ", FONT_SIZE: 20 }, { text: "ঘ", alignment: "SUPERSCRIPT" }, "ঙ"),
      ],
    });
    doc.world.inserted = inserted;
    const script = new AppsScript(doc);
    const sections = read(script);
    const [linked, mixed] = find(sections, WRONG);
    assert.deepEqual(replace(script, [linked, mixed]).outcomes, ["done", "done"]);
    const [first, second, third] = doc.tabs[0].body.children;
    assert.deepEqual(runs(first.children[0]), [
      { text: "আমার ", look: { ITALIC: true } },
      { text: RIGHT, look: { BOLD: true, FOREGROUND_COLOR: "#1155cc", LINK_URL: "https://example.com", UNDERLINE: true } },
      { text: " সুন্দর", look: {} },
    ].map((run) => ({ ...run, look: sorted(run.look) })));
    assert.deepEqual(runs(second.children[0]), [
      { text: "বাংলা", look: { BOLD: true } },
      { text: "দেশ", look: { ITALIC: true } },
      { text: " আছে", look: {} },
    ]);

    const [sup] = find(read(script), "ঘ");
    assert.deepEqual(replace(script, [sup], "চছ").outcomes, ["done"]);
    assert.deepEqual(runs(third.children[0]).at(-2), { text: "চছ", look: { alignment: "SUPERSCRIPT" } });
  });
}

/** Attributes in the order DocumentApp lists them, which is the fake's order too. */
function sorted(look: Record<string, unknown>): Record<string, unknown> {
  const order = ["BOLD", "ITALIC", "UNDERLINE", "FOREGROUND_COLOR", "LINK_URL"];
  return Object.fromEntries(order.filter((key) => key in look).map((key) => [key, look[key]]));
}

test("adds, removes and swaps letters at either end of a word", () => {
  for (const [from, to] of [["কখগ", "ঙকখগ"], ["কখগ", "কখগঙ"], ["কখগ", "খগ"], ["কখগ", "কখ"], ["কখগ", "চছজঝঞ"], ["ককক", "কক"], ["কখ", "ক খ"]]) {
    const doc = new FakeDocument({ body: [p("আগে ", { text: from, BOLD: true }, " পরে")] });
    const script = new AppsScript(doc);
    assert.deepEqual(replace(script, find(read(script), from), to).outcomes, ["done"]);
    assert.deepEqual(runs(doc.tabs[0].body.children[0].children[0]), [
      { text: "আগে ", look: {} },
      { text: to, look: { BOLD: true } },
      { text: " পরে", look: {} },
    ]);
  }
});

test("replaces every occurrence, including several in one paragraph and outside the body", () => {
  const doc = new FakeDocument({
    header: [p(WRONG)],
    body: [p(`${WRONG} ও ${WRONG}, ${WRONG}`, footnote(`দেখুন ${WRONG}`)), table([WRONG, WRONG])],
  });
  const script = new AppsScript(doc);
  const sections = read(script);
  const issues = find(sections, WRONG);
  assert.equal(issues.length, 7);
  const result = replace(script, issues);
  assert.deepEqual(result.outcomes, Array(7).fill("done"));
  assert.equal(result.changed, false);
  assert.equal(find(read(script), WRONG).length, 0);
  assert.equal(doc.text, `${RIGHT} ও ${RIGHT}, ${RIGHT}\n${RIGHT}\n${RIGHT}`);
  assert.deepEqual(result.prints, Object.fromEntries(read(script).map((s) => [`${s.kind}:${s.tab}`, s.print])));
});

test("follows a word that moved when its surroundings still identify it", () => {
  const doc = new FakeDocument({ body: [p("আগের অনুচ্ছেদ"), p(`আমাদের ${WRONG} সুন্দর`)] });
  const script = new AppsScript(doc);
  const [issue] = find(read(script), WRONG);
  doc.edit((body) => body.unshift(p("নতুন"), p("আরও নতুন")));
  const result = replace(script, [issue]);
  assert.deepEqual(result, { outcomes: ["done"], changed: true, prints: {} });
  assert.equal(doc.text, `নতুন\nআরও নতুন\nআগের অনুচ্ছেদ\nআমাদের ${RIGHT} সুন্দর`);
});

const untouched: [string, () => Node[], (body: Node[]) => void][] = [
  ["the word was edited", () => [p(`আমার ${WRONG} ভালো`)], (body) => body.splice(0, 1, p("আমার বাংলাদেসী ভালো"))],
  ["the word was deleted", () => [p(`আমার ${WRONG} ভালো`)], (body) => body.splice(0, 1, p("আমার ভালো"))],
  ["letters were added next to it", () => [p(WRONG)], (body) => body.splice(0, 1, p(`${WRONG}ই`))],
  ["the text around it changed", () => [p(`আমার ${WRONG} ভালো`)], (body) => body.splice(0, 1, p(`তোমার ${WRONG} ভালো`))],
  ["one of two identical cells was deleted", () => [p(WRONG), p(WRONG)], (body) => body.splice(0, 1)],
  ["a copy of its paragraph was pasted", () => [p(WRONG)], (body) => body.unshift(p(WRONG))],
  ["its paragraph became a table", () => [p("এক"), p(`আমার ${WRONG}`)], (body) => body.splice(0, 2, table(["এক"]))],
];

for (const [when, before, change] of untouched) {
  test(`replaces and selects nothing when ${when}`, () => {
    const doc = new FakeDocument({ body: before() });
    const script = new AppsScript(doc);
    const [issue] = find(read(script), WRONG);
    doc.edit(change);
    const after = doc.text;
    const result = replace(script, [issue]);
    assert.deepEqual(result, { outcomes: ["stale"], changed: true, prints: {} });
    assert.equal(doc.text, after);
    assert.equal(script.run("selectWord", targetOf(issue)) as Outcome, "stale");
    assert.equal(doc.world.selection, null);
  });
}

test("a footnote deleted before another with the same text is not mistaken for it", () => {
  const doc = new FakeDocument({ body: [p("ক", footnote(WRONG)), p("খ", footnote(WRONG))] });
  const script = new AppsScript(doc);
  const [first] = find(read(script), WRONG);
  doc.edit((body) => body.splice(0, 1));
  assert.deepEqual(replace(script, [first]).outcomes, ["stale"]);
});

test("a deleted tab is reported, not guessed", () => {
  const doc = new FakeDocument({ body: [p("ক")] }, { title: "দুই", body: [p(WRONG)] });
  const script = new AppsScript(doc);
  const [issue] = find(read(script), WRONG);
  doc.tabs.pop();
  assert.deepEqual(replace(script, [issue]).outcomes, ["stale"]);
});

test("the same place sent twice is replaced once", () => {
  const doc = new FakeDocument({ body: [p(`আমার ${WRONG}`)] });
  const script = new AppsScript(doc);
  const [issue] = find(read(script), WRONG);
  replace(script, [issue, issue]);
  assert.equal(doc.text, `আমার ${RIGHT}`);
});

test("selects a word in another tab and leaves the document alone", () => {
  const doc = new FakeDocument({ body: [p("ক")] }, { title: "দুই", body: [p(`আমার ${WRONG} দেশ`)] });
  const script = new AppsScript(doc);
  const [issue] = find(read(script), WRONG);
  const before = JSON.stringify(read(script));
  assert.equal(script.run("selectWord", targetOf(issue)), "done");
  assert.deepEqual(doc.world.selection, { tab: "t.1", text: WRONG, start: 5, end: 12 });
  assert.equal(JSON.stringify(read(script)), before);
});

test("settings default to Bengali and strict, and keep a dictionary larger than one property", () => {
  const script = new AppsScript(new FakeDocument({ body: [p("ক")] }));
  const settings = () => (script.run("openDocument") as Opening).settings;
  assert.deepEqual(settings(), { strict: true, lang: "bn", words: [] });
  script.run("saveSettings", { strict: false, lang: "en" });
  assert.deepEqual(settings(), { strict: false, lang: "en", words: [] });

  const digit = (index: number, place: number) => "কখগঘঙচছজঝঞ"[Math.floor(index / place) % 10];
  const words = Array.from({ length: 900 }, (_, index) => `শব্দতালিকা${digit(index, 100)}${digit(index, 10)}${digit(index, 1)}`);
  for (const word of words) script.run("saveSettings", { addWord: ` ${word} ` });
  assert.deepEqual(settings().words, words);
  assert.ok(script.properties.has("words.4"));
  script.run("saveSettings", { addWord: words[0] });
  assert.equal(settings().words.length, 900);
  for (const word of words.slice(3)) script.run("saveSettings", { removeWord: word });
  assert.deepEqual(settings().words, words.slice(0, 3));
  assert.ok(!script.properties.has("words.1"));
});

test("the menu is added in every authorization mode and opens the sidebar", () => {
  const script = new AppsScript(new FakeDocument({ body: [p("ক")] }));
  script.run("saveSettings", { lang: "en" });
  script.run("onOpen", { authMode: "NONE" });
  assert.deepEqual(script.menu, [{ caption: "বানান যাচাই করুন", run: "showSidebar" }]);
  script.run("onOpen", { authMode: "LIMITED" });
  assert.deepEqual(script.menu, [{ caption: "Check spelling", run: "showSidebar" }]);
  script.run("onInstall", { authMode: "FULL" });
  assert.equal(script.menu.length, 1);
  script.run(script.menu[0].run);
  assert.equal(script.sidebar?.title, "Bengali Spell Checker");
  assert.match(script.sidebar?.html ?? "", /<html lang="bn">/);
});
