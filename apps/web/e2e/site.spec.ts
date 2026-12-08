import { expect, test } from "@playwright/test";

const slugs = ["", "guide/", "vscode/", "cli/", "npm/", "rust/", "http-api/", "dictionary/"];
const prefix = { bn: "/", en: "/en/" } as const;

for (const lang of ["bn", "en"] as const) {
  for (const slug of slugs) {
    test(`${lang} ${slug || "home"} has its language, alternates and an editor button`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      const path = `${prefix[lang]}${slug}`;
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://bnspell.habibium.com${path}`);
      await expect(page.locator('link[hreflang="bn"]')).toHaveAttribute("href", `https://bnspell.habibium.com/${slug}`);
      await expect(page.locator('link[hreflang="en"]')).toHaveAttribute("href", `https://bnspell.habibium.com/en/${slug}`);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://bnspell.habibium.com/og.jpg");
      await expect(page.locator(".site-header .header-cta")).toHaveAttribute("href", `${prefix[lang]}editor/`);
      await expect(page.locator("h1")).toHaveCount(1);
      const other = lang === "bn" ? "en" : "bn";
      await expect(page.locator(".site-header .lang-link")).toHaveAttribute("href", `${prefix[other]}${slug}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }
}

test("the Bengali editor speaks Bengali and links back home", async ({ page }) => {
  await page.goto("/editor/");
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.getByRole("button", { name: "খুলুন" })).toBeVisible();
  await expect(page.locator(".toolbar .brand")).toHaveAttribute("href", "/");
  await expect(page.locator(".toolbar .lang-switch")).toHaveAttribute("href", "/en/editor/");
  await expect(page.getByRole("progressbar")).toHaveCount(0, { timeout: 60_000 });
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("ঢাকা শহরে বাংলাদেস।");
  await expect(page.locator(".cm-lintRange-error", { hasText: "বাংলাদেস" })).toBeVisible();
  await expect(page.locator(".statusbar")).toContainText("১টি ভুল বানান");
  await expect(page.locator(".statusbar")).toContainText("৩টি শব্দ");
  await page.locator(".cm-lintRange-error").click();
  await expect(page.locator(".suggest-popover").getByText("এড়িয়ে যান")).toBeVisible();
});

test("an unknown address is a real 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page/");
  expect(response?.status()).toBe(404);
  await expect(page.locator("h1")).toHaveText("পাতাটি পাওয়া যায়নি");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
});

test("the sitemap lists every page in both languages", async ({ request }) => {
  const body = await (await request.get("/sitemap.xml")).text();
  expect(body.match(/<loc>/g)).toHaveLength(18);
  expect(body).toContain('hreflang="x-default" href="https://bnspell.habibium.com/editor/"');
});
