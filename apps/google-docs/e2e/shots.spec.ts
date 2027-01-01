import { FakeDocument, footnote, p, table } from "../test/fake/document.ts";
import { expect, test } from "./host.ts";

test.skip(!process.env.SHOTS, "Run with pnpm shots");
test.use({ viewport: { width: 300, height: 760 }, deviceScaleFactor: 2 });

const document = () =>
  new FakeDocument({
    title: "খসড়া",
    body: [
      p("আমাদের বাংলাদেস অনেক সুন্দর। এ দেশের মানুষ অতিথিপরায়ণ।", footnote("বাংলাদেস ও প্রকৃতি")),
      p("আগামী জানুয়ারী মাসে সভা হবে। সবাইকে উপস্তিত থাকার অনুরোধ করা হলো।"),
      table(["বাংলাদেস", "ঢাকা"], ["গবেষনা", "শিক্ষা"]),
      p("প্রতিষ্ঠানের কর্মচারীরা সময়মতো পৌছেছেন।"),
    ],
  });

for (const lang of ["bn", "en"] as const) {
  test(`screenshots in ${lang}`, async ({ sidebar, page }) => {
    const { frame } = await sidebar(document());
    await expect(frame.locator(".issue").first()).toBeVisible();
    if (lang === "en") {
      await frame.locator("summary").click();
      await frame.getByText("English").click();
      await frame.locator("summary").click();
    }
    const shot = (name: string) => page.screenshot({ path: `screenshots/${name}-${lang}.png` });
    await frame.locator("h1").click();
    await shot("list");
    await frame.locator(".issue").first().click();
    await expect(frame.locator(".action")).toBeVisible();
    await shot("suggestions");
    await frame.locator(".all").click();
    await expect(frame.locator(".variant .panel .action")).toBeVisible();
    await shot("replaced");
    await frame.locator("summary").click();
    await frame.locator("#word").fill("পদ্মাসেতু");
    await frame.locator("#word").press("Enter");
    await expect(frame.locator("#words li")).toHaveCount(1);
    await frame.locator("footer").scrollIntoViewIfNeeded();
    await shot("settings");
  });
}
