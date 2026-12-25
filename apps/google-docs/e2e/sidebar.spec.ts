import type { FrameLocator, Page } from "@playwright/test";
import { FakeDocument, footnote, p, table } from "../test/fake/document.ts";
import { expect, test } from "./host.ts";

const story = () =>
  new FakeDocument(
    {
      title: "খসড়া",
      header: [p("বাংলাদেস প্রতিবেদন")],
      body: [
        p("আমাদের ", { text: "বাংলাদেস", BOLD: true }, " অনেক সুন্দর।", footnote("দেখুন, বাংলাদেস ও প্রকৃতি।")),
        p("সভা হবে জানুয়ারী মাসে।"),
        table(["বাংলাদেস", "ঢাকা"]),
        p("আমি ভাত খাইইই না।"),
      ],
    },
    { title: "নোট", body: [p("বাংলাদেস নিয়ে নোট।")] },
  );

const issue = (frame: FrameLocator, word: string) => frame.locator(".issue", { hasText: word });
const heading = (frame: FrameLocator) => frame.getByRole("heading", { level: 1 });

test("lists misspellings and variants, in Bengali and strict by default", async ({ sidebar }) => {
  const { frame } = await sidebar(story());
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে ৭টি ভুল বানান");
  await expect(frame.locator(".word")).toHaveText(["বাংলাদেস", "জানুয়ারী", "খাইইই"]);
  await expect(issue(frame, "বাংলাদেস")).toContainText("×৫");
  await expect(issue(frame, "জানুয়ারী")).toContainText("প্রমিত নয়");
  await expect(frame.locator("html")).toHaveAttribute("lang", "bn");
  await frame.getByText("সেটিংস").click();
  await expect(frame.getByRole("switch", { name: "স্ট্রিক্ট মোড" })).toBeChecked();
});

test("replaces one occurrence, keeps its formatting, and moves on", async ({ sidebar }) => {
  const document = story();
  const { frame, calls } = await sidebar(document);
  await issue(frame, "বাংলাদেস").click();
  await expect(frame.getByRole("radio", { name: "বাংলাদেশ", exact: true })).toBeChecked();
  await expect(frame.locator(".snippet")).toHaveText("আমাদের বাংলাদেস অনেক সুন্দর।");
  await frame.getByRole("button", { name: "বদলান", exact: true }).click();
  await expect(frame.getByRole("status")).toHaveText("“বাংলাদেস” বদলে “বাংলাদেশ” করা হয়েছে।");
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে ৬টি ভুল বানান");
  expect(document.text).toContain("আমাদের বাংলাদেশ অনেক সুন্দর।");
  const [run] = document.tabs[0].body.children[0].children as { runs?(): unknown }[];
  expect(run.runs?.()).toEqual([
    { text: "আমাদের ", look: {} },
    { text: "বাংলাদেশ", look: { BOLD: true } },
    { text: " অনেক সুন্দর।", look: {} },
  ]);
  // The scan is still valid, so the document is not read again.
  expect(calls.filter((name) => name === "readTab")).toHaveLength(2);
  await expect(issue(frame, "বাংলাদেস")).toBeFocused();
});

test("replaces every occurrence in all tabs, headers, tables and footnotes", async ({ sidebar }) => {
  const document = story();
  const { frame } = await sidebar(document);
  await issue(frame, "বাংলাদেস").click();
  await frame.getByRole("button", { name: "৫টিই বদলান" }).click();
  await expect(frame.getByRole("status")).toHaveText("৫টি জায়গায় “বাংলাদেস” বদলে “বাংলাদেশ” করা হয়েছে।");
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে ২টি ভুল বানান");
  for (const tab of document.tabs) expect(tab.body.text).not.toContain("বাংলাদেস");
  expect(document.tabs[0].header?.text).toBe("বাংলাদেশ প্রতিবেদন");
  await expect(issue(frame, "জানুয়ারী")).toBeFocused();
  await expect(frame.getByText("বাংলা একাডেমির প্রমিত বানান অন্যটি।")).toBeVisible();
});

test("steps through occurrences and selects them in the document", async ({ sidebar }) => {
  const document = story();
  const { frame } = await sidebar(document);
  await issue(frame, "বাংলাদেস").click();
  await frame.getByRole("button", { name: "ডকুমেন্টে দেখুন" }).click();
  await expect(frame.getByRole("status")).toHaveText("“বাংলাদেস” ডকুমেন্টে সিলেক্ট করা হয়েছে।");
  expect(document.world.selection).toMatchObject({ tab: "t.0", text: "বাংলাদেস", start: 7 });
  await frame.getByRole("button", { name: "আগেরটি" }).click();
  await expect(frame.getByText("৫টির মধ্যে ৫ নম্বর")).toBeVisible();
  await expect.poll(() => document.world.selection).toMatchObject({ tab: "t.1", start: 0 });
  await expect(frame.getByRole("button", { name: "আগেরটি" })).toBeFocused();
  await frame.getByRole("button", { name: "আগেরটি" }).click();
  await expect(frame.getByText("খসড়া · ফুটনোট")).toBeVisible();
});

test("changes nothing when the text was edited after the scan", async ({ sidebar }) => {
  const document = new FakeDocument({ body: [p("আমার বাংলাদেস ভালো")] });
  const { frame } = await sidebar(document);
  await issue(frame, "বাংলাদেস").click();
  await expect(frame.getByRole("radio").first()).toBeVisible();
  document.edit((body) => body.splice(0, 1, p("তোমার বাংলাদেসগুলো ভালো")));
  await frame.getByRole("button", { name: "বদলান", exact: true }).click();
  await expect(frame.getByRole("status")).toContainText("লেখাটি এর মধ্যে পাল্টে গেছে, তাই কিছু বদলানো হয়নি।");
  expect(document.text).toBe("তোমার বাংলাদেসগুলো ভালো");
});

test("replace all leaves the edited places alone and says so", async ({ sidebar }) => {
  const document = new FakeDocument({ body: [p("এক বাংলাদেস"), p("দুই বাংলাদেস"), p("তিন বাংলাদেস")] });
  const { frame } = await sidebar(document);
  await issue(frame, "বাংলাদেস").click();
  await expect(frame.getByRole("button", { name: "৩টিই বদলান" })).toBeVisible();
  document.edit((body) => body.splice(1, 1, p("দুই লাইন মুছে গেছে")));
  await frame.getByRole("button", { name: "৩টিই বদলান" }).click();
  await expect(frame.getByRole("status")).toHaveText(
    "২টি জায়গায় “বাংলাদেস” বদলে “বাংলাদেশ” করা হয়েছে। ১টি জায়গার লেখা এর মধ্যে পাল্টে গেছে, তাই সেখানে হাত দেওয়া হয়নি।",
  );
  expect(document.text).toBe("এক বাংলাদেশ\nদুই লাইন মুছে গেছে\nতিন বাংলাদেশ");
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে কোনো ভুল বানান নেই");
});

test("strict mode, language, ignore and the dictionary work and are saved", async ({ sidebar }) => {
  const { frame, script } = await sidebar(story());
  await issue(frame, "খাইইই").click();
  await frame.getByRole("button", { name: "এড়িয়ে যান" }).click();
  await expect(issue(frame, "খাইইই")).toHaveCount(0);
  await expect(issue(frame, "জানুয়ারী")).toBeFocused();

  await frame.getByText("সেটিংস").click();
  await frame.getByRole("switch").click();
  await expect(issue(frame, "জানুয়ারী")).toHaveCount(0);
  await frame.getByRole("switch").click();
  await expect(issue(frame, "জানুয়ারী")).toHaveCount(1);

  await frame.getByText("English").click();
  await expect(heading(frame)).toHaveText("6 misspellings in this document");
  await issue(frame, "বাংলাদেস").click();
  await frame.getByRole("button", { name: "Add to dictionary" }).click();
  await expect(issue(frame, "বাংলাদেস")).toHaveCount(0);
  await frame.getByRole("textbox", { name: "New word" }).fill("জানুয়ারী");
  await frame.getByRole("textbox", { name: "New word" }).press("Enter");
  await expect(heading(frame)).toHaveText("No misspellings in this document");
  await frame.getByRole("button", { name: "Remove জানুয়ারী" }).click();
  await expect(heading(frame)).toHaveText("1 misspelling in this document");
  expect(Object.fromEntries(script.properties)).toEqual({ strict: "true", lang: "en", "words.0": '["বাংলাদেস"]' });
});

test("works with the keyboard alone", async ({ sidebar, page }) => {
  const document = new FakeDocument({ body: [p("আমার বাংলাদেস ভালো")] });
  const { frame } = await sidebar(document);
  await issue(frame, "বাংলাদেস").focus();
  await page.keyboard.press("Enter");
  const first = frame.getByRole("radio").first();
  await expect(first).toBeVisible();
  await tabTo(page, frame, first);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Tab");
  await expect(frame.getByRole("button", { name: "বদলান", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে কোনো ভুল বানান নেই");
  await expect(heading(frame)).toBeFocused();
  expect(document.text).toBe("আমার বাংলাদেশ ভালো");
});

async function tabTo(page: Page, frame: FrameLocator, wanted: ReturnType<FrameLocator["locator"]>): Promise<void> {
  for (let i = 0; i < 10; i++) {
    if (await wanted.evaluate((node) => node === node.ownerDocument.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${String(wanted)} in ${String(frame)}`);
}

test("a double click replaces once", async ({ sidebar }) => {
  const document = new FakeDocument({ body: [p("এক বাংলাদেস"), p("দুই বাংলাদেস")] });
  const { frame, calls, before } = await sidebar(document);
  await issue(frame, "বাংলাদেস").click();
  before.hook = (name) => name === "replaceWords" && new Promise((resolve) => setTimeout(resolve, 300));
  const button = frame.getByRole("button", { name: "বদলান", exact: true });
  await button.dblclick();
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে ১টি ভুল বানান");
  expect(calls.filter((name) => name === "replaceWords")).toHaveLength(1);
});

test("explains failures and recovers", async ({ sidebar }) => {
  const document = new FakeDocument({ body: [p("আমার বাংলাদেস ভালো")] });
  const { frame, before } = await sidebar(document);
  await issue(frame, "বাংলাদেস").click();
  await expect(frame.getByRole("radio").first()).toBeVisible();
  document.world.readOnly = true;
  await frame.getByRole("button", { name: "বদলান", exact: true }).click();
  await expect(frame.getByRole("status")).toContainText("এডিট করার অনুমতি");
  await expect(issue(frame, "বাংলাদেস")).toBeFocused();

  before.hook = () => {
    throw new Error("PERMISSION_DENIED");
  };
  await frame.getByRole("button", { name: "আবার যাচাই করুন" }).click();
  await expect(heading(frame)).toHaveText("ডকুমেন্ট পড়া গেল না।");
  before.hook = undefined;
  await frame.getByRole("button", { name: "আবার চেষ্টা করুন" }).click();
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে ১টি ভুল বানান");
});

test("a failed dictionary load can be tried again", async ({ sidebar }) => {
  const document = new FakeDocument({ body: [p("আমার বাংলাদেস ভালো")] });
  const { frame, before } = await sidebar(document, (name) => {
    if (name === "enginePart") throw new Error("We're sorry, a server error occurred.");
  });
  await expect(heading(frame)).toHaveText("বানান যাচাই এখন কাজ করছে না।");
  before.hook = undefined;
  await frame.getByRole("button", { name: "আবার চেষ্টা করুন" }).click();
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে ১টি ভুল বানান");
});

test("runs in a frame that cannot reach the network", async ({ sidebar, page }) => {
  const { frame } = await sidebar(story());
  await expect(heading(frame)).toContainText("৭টি");
  const inner = page.frame("userHtmlFrame") ?? page.frames().at(-1)!;
  const blocked = await inner.evaluate(
    () =>
      new Promise((resolve) => {
        document.addEventListener("securitypolicyviolation", (event) => resolve(event.effectiveDirective));
        const image = new Image();
        image.src = "https://example.com/a.png";
      }),
  );
  expect(blocked).toBe("img-src");
});

test("the second opening takes the engine from the browser cache", async ({ sidebar, page }) => {
  const { frame, calls } = await sidebar(story());
  await expect(heading(frame)).toContainText("৭টি");
  const parts = () => calls.filter((name) => name === "enginePart").length;
  const first = parts();
  expect(first).toBeGreaterThan(1);
  await page.reload();
  await expect(heading(frame)).toContainText("৭টি");
  expect(parts()).toBe(first);
});

test("says when there is nothing to check", async ({ sidebar }) => {
  const { frame } = await sidebar(new FakeDocument({ body: [p("English only")] }));
  await expect(heading(frame)).toHaveText("এই ডকুমেন্টে কোনো বাংলা লেখা নেই");
});
