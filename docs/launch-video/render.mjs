// Usage: node docs/launch-video/render.mjs [lang-shape ...]   e.g. bn-wide bn-tall en-wide en-tall
//        node docs/launch-video/render.mjs --still 5.5 bn-wide   writes one frame
// Needs ffmpeg, the promo videos from `pnpm --filter browser-extension store:video` for the real footage,
// and out/music.wav from audio.py.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const here = import.meta.dirname;
const root = join(here, "../..");
const require = createRequire(join(root, "apps/web/package.json"));
const { chromium } = require("@playwright/test");
const logos = require("@iconify-json/logos/icons.json");

const FPS = 30;
const PAGES = 3;
const SIZE = { wide: [1920, 1080], tall: [1080, 1920] };
// Where the real footage of a fix starts in each promo, in seconds. It plays at double speed.
const CLIP_START = { bn: 30.5, en: 30.5 };

const args = process.argv.slice(2);
const still = args[0] === "--still" ? args.splice(0, 2)[1].split(",").map(Number) : null;
const targets = args.length ? args : ["bn-wide", "bn-tall", "en-wide", "en-tall"];
const out = join(here, "out");
mkdirSync(out, { recursive: true });

function clip(lang) {
  const dir = join(out, `clip-${lang}`);
  if (!existsSync(dir)) {
    mkdirSync(dir);
    const source = join(root, `apps/browser-extension/dist/video/promo-${lang}.mp4`);
    execFileSync("ffmpeg", ["-v", "error", "-ss", String(CLIP_START[lang]), "-t", "8", "-i", source, "-vf", "crop=1320:840:300:220,setpts=PTS/2,fps=30", "-q:v", "2", join(dir, "%03d.jpg")]);
  }
  return readdirSync(dir).length;
}

const icons = ["chrome", "microsoft-edge", "firefox", "visual-studio-code"].map((name) => {
  const icon = logos.icons[name];
  return `<svg viewBox="0 0 ${icon.width ?? logos.width} ${icon.height ?? logos.height}">${icon.body}</svg>`;
});

async function open(browser, lang, shape) {
  const [width, height] = SIZE[shape];
  const page = await browser.newPage({ viewport: { width, height } });
  page.on("pageerror", (error) => { throw error; });
  await page.addInitScript((assets) => { window.ASSETS = assets; }, { icons, count: clip(lang) });
  await page.goto(`${pathToFileURL(join(here, "video.html"))}?lang=${lang}&shape=${shape}`);
  await page.evaluate(() => window.ready);
  return page;
}

async function render(browser, target) {
  const [lang, shape] = target.split("-");
  const pages = await Promise.all(Array.from({ length: still ? 1 : PAGES }, () => open(browser, lang, shape)));
  const shoot = async (page, seconds) => {
    await page.evaluate((t) => window.seek(t), seconds);
    return page.screenshot({ type: "jpeg", quality: 95 });
  };
  if (still) {
    for (const seconds of still) {
      await pages[0].evaluate((t) => window.seek(t), seconds);
      await pages[0].screenshot({ path: join(out, `still-${target}-${seconds}.png`) });
    }
    return;
  }
  const total = Math.round((await pages[0].evaluate(() => window.DURATION)) * FPS);
  const file = join(out, `launch-${target}.mp4`);
  const ffmpeg = spawn("ffmpeg", [
    "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-i", join(out, "music.wav"),
    "-vf", "noise=alls=3:allf=t", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", file,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  for (let first = 0; first < total; first += PAGES) {
    const batch = await Promise.all(pages.map((page, i) => (first + i < total ? shoot(page, (first + i) / FPS) : null)));
    for (const image of batch) if (image && !ffmpeg.stdin.write(image)) await once(ffmpeg.stdin, "drain");
  }
  ffmpeg.stdin.end();
  const [code] = await once(ffmpeg, "close");
  if (code !== 0) throw new Error(`ffmpeg exited with ${code}`);
  console.log(file);
}

const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
await Promise.all(targets.map((target) => render(browser, target)));
await browser.close();
