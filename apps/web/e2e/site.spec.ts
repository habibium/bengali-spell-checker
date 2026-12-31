import { expect, test } from "@playwright/test";

const slugs = ["", "guide/", "browser-extension/", "vscode/", "cli/", "npm/", "rust/", "http-api/", "dictionary/", "ms-word-bangla-spell-check/", "privacy/"];
const prefix = { bn: "/bn/", en: "/" } as const;

for (const lang of ["bn", "en"] as const) {
  for (const slug of slugs) {
    test(`${lang} ${slug || "home"} has its language, alternates and an editor button`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      const path = `${prefix[lang]}${slug}`;
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://bnspell.habibium.com${path}`);
      await expect(page.locator('link[hreflang="bn"]')).toHaveAttribute("href", `https://bnspell.habibium.com/bn/${slug}`);
      await expect(page.locator('link[hreflang="en"]')).toHaveAttribute("href", `https://bnspell.habibium.com/${slug}`);
      await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute("href", `https://bnspell.habibium.com/${slug}`);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /^https:\/\/bnspell\.habibium\.com\/og\.jpg\?v=[0-9a-f]{8}$/);
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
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
  await page.goto("/bn/editor/");
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.getByRole("button", { name: "খুলুন" })).toBeVisible();
  await expect(page.locator(".toolbar .brand")).toHaveAttribute("href", "/bn/");
  await expect(page.locator(".toolbar .lang-switch")).toHaveAttribute("href", "/editor/");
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
  await expect(page.locator("h1")).toHaveText("Page not found");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");

  const bengali = await page.goto("/bn/no-such-page/");
  expect(bengali?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
});

test("old /en/ addresses and missing slashes redirect", async ({ page }) => {
  for (const [from, to] of [["/en", "/"], ["/en/", "/"], ["/en/guide/", "/guide/"], ["/bn/editor", "/bn/editor/"]]) {
    await page.goto(from!);
    expect(new URL(page.url()).pathname, from).toBe(to);
  }
});

test("hosting settings reach the browser", async ({ request }) => {
  const home = await request.get("/");
  expect(home.headers()).toMatchObject({ "x-content-type-options": "nosniff", "x-frame-options": "SAMEORIGIN" });
  const script = (await home.text()).match(/\/assets\/[^"]+\.js/)![0];
  expect((await request.get(script)).headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  expect((await request.get("/bn_BD/bn_BD.dic")).headers()["content-type"]).toBe("text/plain; charset=utf-8");
  expect((await request.get("/bn_BD/bengali_spell_checker_wasm_bg.wasm")).headers()["content-type"]).toBe("application/wasm");
  expect((await request.get("/_headers")).status()).toBe(404);

  const part = await request.get("/launch-bn.mp4", { headers: { Range: "bytes=0-1" } });
  expect(part.status()).toBe(206);
  expect(part.headers()["content-range"]).toMatch(/^bytes 0-1\/\d+$/);
});

test("visits, editor starts and install clicks are counted without what was typed", async ({ page, context }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await context.route(/chromewebstore/, (route) => route.fulfill({ body: "store" }));
  const sent: Record<string, string>[] = [];
  const statuses: number[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/count")) sent.push(JSON.parse(request.postData()!));
  });
  page.on("response", (response) => {
    if (response.url().endsWith("/count")) statuses.push(response.status());
  });

  await page.goto("/browser-extension/?from=fb-page");
  await expect(page).toHaveURL(/browser-extension\/$/);
  await page.locator(".browser-card a").first().click();
  // The browser still sends a beacon after the page is left, but Playwright no longer sees its answer.
  await expect.poll(() => statuses).toHaveLength(2);
  await page.goto("/editor/?from=fb-page");
  await expect.poll(() => sent.map(({ event, path, target, from }) => [event, path, target, from]), { timeout: 60_000 }).toEqual([
    ["view", "/browser-extension/", "", "fb-page"],
    ["install", "/browser-extension/", "chrome", "fb-page"],
    ["view", "/editor/", "", "fb-page"],
    ["editor", "/editor/", "", "fb-page"],
  ]);
  await page.locator(".cm-content").click();
  await page.keyboard.insertText("গোপন লেখা");
  await page.waitForTimeout(500);
  expect(sent).toHaveLength(4);
  await expect.poll(() => statuses).toEqual([204, 204, 204, 204]);
  expect(await context.cookies()).toEqual([]);
});

test("sitemap, robots.txt, and llms.txt are served with i18n alternates", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap: https://bnspell.habibium.com/sitemap-index.xml");

  const index = await (await request.get("/sitemap-index.xml")).text();
  expect(index).toContain("https://bnspell.habibium.com/sitemap-0.xml");

  const body = await (await request.get("/sitemap-0.xml")).text();
  expect(body.match(/<loc>/g)).toHaveLength(28);
  for (const path of ["/bn/shuddho-banan/", "/bn/bananer-niyom/", "/bn/ki-naki-kee/"]) {
    expect(body).toMatch(new RegExp(`<loc>https://bnspell\\.habibium\\.com${path}</loc></url>`));
  }
  expect(body.match(/hreflang="bn-Latn"/g)).toHaveLength(3);
  expect(body).toContain("https://bnspell.habibium.com/bn/browser-extension/");
  expect(body).toContain("https://bnspell.habibium.com/privacy/");
  expect(body).toContain('hreflang="x-default" href="https://bnspell.habibium.com/editor/"');
  expect(body).toContain('hreflang="bn" href="https://bnspell.habibium.com/bn/"');
  expect(body).toContain('hreflang="en" href="https://bnspell.habibium.com/"');

  const llms = await request.get("/llms.txt");
  expect(llms.status()).toBe(200);
  expect(await llms.text()).toContain("Bangla Spell Checker");

  const llmsFull = await request.get("/llms-full.txt");
  expect(llmsFull.status()).toBe(200);
  expect(await llmsFull.text()).toContain("habibium.bengali-spell-checker-vscode");
  expect(await llmsFull.text()).toContain("https://bnspell.habibium.com/browser-extension/");
});

test("each language's editor page has its own text without JavaScript", async ({ request }) => {
  const [en, bn] = await Promise.all(["/editor/", "/bn/editor/"].map(async (path) => (await request.get(path)).text()));
  expect(en).toContain(">Online Bangla spelling check</h1>");
  expect(bn).toContain(">অনলাইনে বাংলা বানান চেক ও সংশোধন</h1>");
});

test("the editor opens its instructions", async ({ page }) => {
  await page.goto("/bn/editor/");
  await page.getByRole("button", { name: "ব্যবহারের নিয়ম" }).click();
  await expect(page.getByRole("heading", { name: "অনলাইনে বাংলা বানান চেক ও সংশোধন" })).toBeVisible();
  await page.getByRole("button", { name: "বন্ধ করুন" }).click();
  await expect(page.locator("#editor-about")).toBeHidden();
});

test("the spelling list finds a word by its wrong or right form", async ({ page }) => {
  await page.goto("/bn/shuddho-banan/");
  const rows = page.locator(".spellings tbody tr:visible");
  expect(await rows.count()).toBeGreaterThan(150);
  await page.getByLabel("শব্দ খুঁজুন").fill("মুহুর্ত");
  await expect(rows).toHaveCount(1);
  await expect(rows.locator("ins")).toHaveText("মুহূর্ত");
  await page.getByLabel("শব্দ খুঁজুন").fill("কম্পিউটার");
  await expect(rows).toHaveCount(0);
  await expect(page.getByText("এই তালিকায় শব্দটি নেই।")).toBeVisible();
});

test("the Banglish page belongs to the home page's languages, and articles stand alone", async ({ page }) => {
  for (const path of ["/", "/bn/", "/bangla-banan-check/"]) {
    await page.goto(path);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://bnspell.habibium.com${path}`);
    expect(await page.locator("link[hreflang]").evaluateAll((links) => links.map((link) => [link.getAttribute("hreflang"), new URL((link as HTMLLinkElement).href).pathname]))).toEqual([
      ["en", "/"],
      ["bn", "/bn/"],
      ["bn-Latn", "/bangla-banan-check/"],
      ["x-default", "/"],
    ]);
  }
  await page.goto("/bn/ki-naki-kee/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://bnspell.habibium.com/bn/ki-naki-kee/");
  await expect(page.locator("link[hreflang]")).toHaveCount(0);
});

test("home page includes structured data JSON-LD", async ({ page }) => {
  await page.goto("/");
  const types = await page.evaluate(() =>
    [...document.querySelectorAll('script[type="application/ld+json"]')].map(
      (el) => JSON.parse(el.textContent ?? "{}")["@type"],
    ),
  );
  expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite", "WebApplication", "FAQPage"]));
});

for (const lang of ["bn", "en"] as const) {
  test(`${lang} browser extension page links every browser to its store`, async ({ page }) => {
    await page.goto(`${prefix[lang]}browser-extension/`);
    const cards = page.locator(".browser-card");
    await expect(cards).toHaveCount(3);
    const stores = [
      "https://chromewebstore.google.com/detail/nnpoakadoihmnpnnnomhncmoojahdale",
      "https://microsoftedge.microsoft.com/addons/detail/mhfggockoillndmcnlleeemchpbedgnn",
      "https://addons.mozilla.org/firefox/addon/bengali-spell-checker/",
    ];
    for (const [index, store] of stores.entries()) {
      await expect(cards.nth(index).locator("a")).toHaveAttribute("href", store);
    }
    await expect(page.locator("#manual-install")).toHaveCount(0);
    await expect(page.locator(".doc .shot img")).toBeVisible();
    await expect(page.locator(`#privacy ~ p a[href="${prefix[lang]}privacy/"]`)).toBeVisible();
    await expect(page.locator(`.site-nav a[href="${prefix[lang]}browser-extension/"]`)).toHaveCount(1);

    const app = await page.evaluate(() =>
      [...document.querySelectorAll('script[type="application/ld+json"]')]
        .map((el) => JSON.parse(el.textContent ?? "{}"))
        .find((schema) => schema["@type"] === "SoftwareApplication"),
    );
    expect(app).toMatchObject({ applicationCategory: "BrowserApplication", url: `https://bnspell.habibium.com${prefix[lang]}browser-extension/` });
  });

  test(`${lang} privacy policy covers each tool and is linked from the footer`, async ({ page }) => {
    await page.goto(prefix[lang]);
    await page.locator(`.site-footer a[href="${prefix[lang]}privacy/"]`).click();
    await expect(page).toHaveURL(new RegExp(`${prefix[lang]}privacy/$`));
    for (const id of ["browser-extension", "website", "http-api", "other-tools", "contact"]) {
      await expect(page.locator(`h2#${id}`)).toBeVisible();
    }
    await expect(page.locator("#browser-extension + ul")).toContainText(lang === "bn" ? "নেটওয়ার্ক রিকোয়েস্ট পাঠায় না" : "makes no network requests");
    await expect(page.locator("#browser-extension + ul")).toContainText("Limited Use");
    await expect(page.locator("#website + ul")).toContainText("Umami");
    await expect(page.locator("#http-api + ul")).toContainText(lang === "bn" ? "আপনার IP ঠিকানা আর রিকোয়েস্টের সময়" : "your IP address and the time");
  });
}

test("the desktop header fits at its narrowest width in both languages", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  for (const path of ["/", "/bn/"]) {
    await page.goto(path);
    await expect(page.locator(".site-nav")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});

test("the home page editor fixes a mistake in one click and checks what is typed", async ({ page }) => {
  await page.goto("/");
  const area = page.getByLabel("Type Bengali here");
  const marks = page.locator(".live-marks mark");
  await expect(marks).toHaveText(["জানুয়ারী", "মুহুর্তগুলো", "ভূল"]);
  await page.locator(".live-pop button", { hasText: "ভুল" }).click();
  await expect(marks).toHaveCount(2);
  await expect(area).toHaveValue(/একটা বানান ভুল ছিল/);
  await page.locator(".live-fixes button", { hasText: "জানুয়ারি" }).click();
  await expect(area).toHaveValue(/^জানুয়ারি মাসে/);

  await area.fill("সড়ক দূর্ঘটনা কমেছে");
  await expect(marks).toHaveText(["দূর্ঘটনা"], { timeout: 60_000 });
  await page.locator(".live-fixes button").click();
  await expect(area).toHaveValue("সড়ক দুর্ঘটনা কমেছে");
  await expect(page.locator(".live-status")).toHaveText("No mistakes");
});

test("the sample's built-in fixes and every word shown as known match the real engine", async ({ page }) => {
  await page.goto("/");
  const area = page.getByLabel("Type Bengali here");
  const sample = await area.inputValue();
  const before = await page.locator(".live-fixes li").allTextContents();
  const words = await page.locator("[data-known] li, .fixes ins").allTextContents();
  expect(words.length).toBeGreaterThan(60);

  await area.fill(words.join(" "));
  await expect(page.locator(".live-status")).toHaveText("No mistakes", { timeout: 60_000 });
  await expect(page.locator(".live-marks mark")).toHaveCount(0);

  await area.fill(sample);
  await expect(page.locator(".live-marks mark")).toHaveCount(3);
  expect(await page.locator(".live-fixes li").allTextContents()).toEqual(before);
});

for (const lang of ["bn", "en"] as const) {
  test(`${lang} home page has its own film and poster`, async ({ page, request }) => {
    await page.goto(prefix[lang]);
    const film = page.locator("video.film");
    await expect(film).toHaveAttribute("src", new RegExp(`^/launch-${lang}\\.mp4\\?v=[0-9a-f]{8}$`));
    for (const attribute of ["src", "poster"]) {
      const response = await request.head((await film.getAttribute(attribute))!);
      expect(response.status(), attribute).toBe(200);
    }
  });
}

test("the speed test times the real engine on this device", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Time it on this device" }).click();
  const result = page.locator("[data-speed-out]");
  await expect(result).toHaveText(/^10,000 words in [\d,]+ ms\. None of them left your device\.$/, { timeout: 60_000 });
});

test("the home page does not scroll sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of ["/", "/bn/"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
  }
});
