import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";

// Composites the recorded scenes into 1920x1080 frames (captions, window, zoom, cursor, cards) and pipes them to ffmpeg.

const appRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://video.invalid";

export const FPS = 30;
/** The recorded page's CSS viewport. Pages run at 200% browser zoom, so raw frames are twice this. */
export const VIEW = { width: 1040, height: 600 };
/** Where the popup capture is drawn, in page CSS pixels; it hangs from the toolbar icon. */
export const POPUP = { x: VIEW.width - 332, y: 6, width: 320 };
/** The toolbar icon drawn in the window bar, in page CSS pixels (negative y is the bar). */
export const ICON = { x: VIEW.width - 26, y: -15 };

const W = 1920;
const H = 1080;
const CAPTION_H = 190;
const K = 1.5;
const BAR = 46;
const WIN_LEFT = (W - VIEW.width * K) / 2;
const WIN_TOP = 24;
const FADE = 600;
const VIEW_H = H - CAPTION_H;
const WIN_W = VIEW.width * K;
const WIN_H = BAR + VIEW.height * K;
/** The page point at the centre of the view when the window is at rest. */
export const REST = { s: 1, x: (W / 2 - WIN_LEFT) / K, y: (VIEW_H / 2 - WIN_TOP - BAR) / K };

export interface Recording {
  name: string;
  /** Scenes on the same page cut without a crossfade. */
  page: string;
  caption: string;
  duration: number;
  frames: { t: number; file: string }[];
  cursor: { t: number; x: number; y: number }[];
  shown: { t: number; on: boolean }[];
  clicks: number[];
  camera: { t: number; dur: number; s: number; x: number; y: number }[];
  popup: { t: number; file: string | null }[];
}

export interface Card {
  title: string;
  lines: string[];
  url?: string;
}

export type Item = { card: "intro" | "offline" | "outro"; ms: number } | { scene: Recording };

interface Camera {
  s: number;
  x: number;
  y: number;
}

interface FrameState {
  captions: { text: string; opacity: number }[];
  shots: { src: string; opacity: number }[];
  popup: { src: string; opacity: number } | null;
  camera: { s: number; tx: number; ty: number };
  cursor: { x: number; y: number; opacity: number; pressed: boolean };
  ripple: { x: number; y: number; progress: number } | null;
  cards: { id: string; opacity: number }[];
  iconActive: boolean;
}

const ease = (p: number) => {
  const x = Math.min(1, Math.max(0, p));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

function lastIndex<T>(items: readonly T[], test: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i] as T)) return i;
  return -1;
}
const last = <T,>(items: readonly T[], test: (item: T) => boolean): T | undefined => items[lastIndex(items, test)];

function fontFace(family: string, file: string, weight: number): string {
  return `@font-face { font-family: "${family}"; src: url(${ORIGIN}/fonts/${file}) format("woff2"); font-weight: ${weight}; font-display: block; }`;
}

const FONTS = [
  ...[400, 600, 700].map((w) => fontFace("V Inter", `inter/files/inter-latin-${w}-normal.woff2`, w)),
  ...[400, 600, 700].map((w) => fontFace("V Bengali", `noto-sans-bengali/files/noto-sans-bengali-bengali-${w}-normal.woff2`, w)),
  ...[600, 700].map((w) => fontFace("V Hind", `hind-siliguri/files/hind-siliguri-bengali-${w}-normal.woff2`, w)),
].join("\n");

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function cardHtml(id: string, card: Card, dark: boolean): string {
  const mark = dark
    ? `<img class="logo" src="${ORIGIN}/icon.png" alt="">`
    : `<svg class="offline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>`;
  return `<section class="card ${dark ? "dark" : "light"}" id="card-${id}"><div class="inner">
    ${mark}<h1>${esc(card.title)}</h1>${card.lines.map((line) => `<p>${esc(line)}</p>`).join("")}
    ${card.url ? `<div class="url">${esc(card.url)}</div>` : ""}
  </div></section>`;
}

function stageHtml(cards: Record<"intro" | "offline" | "outro", Card>): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${FONTS}
  * { box-sizing: border-box; }
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
  body { background: #ecfdf3; color: #0f172a; font-family: "V Inter", "V Bengali", sans-serif; -webkit-font-smoothing: antialiased; }
  .caption { position: absolute; inset: 0 0 auto 0; height: ${CAPTION_H}px; }
  .caption p { position: absolute; inset: 0; margin: 0; display: grid; place-items: center; padding: 0 120px; text-align: center;
    font-size: 46px; line-height: 1.4; font-weight: 600; letter-spacing: -0.005em; }
  #view { position: absolute; left: 0; top: ${CAPTION_H}px; width: ${W}px; height: ${H - CAPTION_H}px; overflow: hidden; }
  #win { position: absolute; left: ${WIN_LEFT}px; top: ${WIN_TOP}px; width: ${VIEW.width * K}px; transform-origin: 0 0;
    border-radius: 16px 16px 0 0; background: #fff; box-shadow: 0 30px 80px rgb(15 23 42 / 0.16), 0 0 0 1px #cfd5dd; }
  .bar { height: ${BAR}px; display: flex; align-items: center; gap: 9px; padding: 0 18px; background: #f1f3f5;
    border-bottom: 1px solid #e2e6ea; border-radius: 16px 16px 0 0; }
  .bar i { width: 13px; height: 13px; border-radius: 50%; background: #d3d8de; }
  .bar .icon { margin-left: auto; width: 34px; height: 34px; border-radius: 8px; display: grid; place-items: center; transition: none; }
  .bar .icon.active { background: #dfe4e9; }
  .bar .icon img { width: 22px; height: 22px; }
  .content { position: relative; width: ${VIEW.width * K}px; height: ${VIEW.height * K}px; overflow: hidden; background: #fff; }
  .content img { position: absolute; inset: 0; width: 100%; height: 100%; }
  #popup { position: absolute; left: ${POPUP.x * K}px; top: ${BAR + POPUP.y * K}px; width: ${POPUP.width * K}px; border-radius: 14px;
    box-shadow: 0 22px 60px rgb(15 23 42 / 0.25), 0 0 0 1px rgb(15 23 42 / 0.12); }
  #cursor { position: absolute; left: 0; top: 0; width: 34px; height: 34px; transform-origin: 3px 3px; filter: drop-shadow(0 2px 3px rgb(0 0 0 / 0.3)); }
  #ripple { position: absolute; border-radius: 50%; background: rgb(11 122 75 / 0.35); border: 2px solid rgb(11 122 75 / 0.6); }
  .card { position: absolute; inset: 0; display: grid; place-items: center; text-align: center; }
  .card .inner { display: flex; flex-direction: column; align-items: center; padding: 0 140px; }
  .card h1 { margin: 0 0 30px; font-family: "V Inter", "V Hind", sans-serif; font-size: 96px; line-height: 1.25; font-weight: 700; letter-spacing: -0.01em; }
  .card p { margin: 0; font-size: 38px; line-height: 1.6; }
  .card.dark { background: #0b7a4b; color: #fff; }
  .card.dark p { color: #d1fae5; }
  .card.light { background: #ecfdf3; }
  .card.light p { color: #334155; }
  .logo { width: 168px; height: 168px; padding: 18px; border-radius: 40px; background: #fff; margin-bottom: 40px; box-shadow: 0 18px 50px rgb(0 0 0 / 0.18); }
  .offline { width: 140px; height: 140px; color: #0b7a4b; margin-bottom: 30px; }
  .url { margin-top: 44px; padding: 14px 40px; border-radius: 999px; background: #fff; color: #0b7a4b; font-size: 44px; font-weight: 600; }
  </style></head><body>
  <div class="caption"><p id="cap0"></p><p id="cap1"></p></div>
  <div id="view">
    <div id="win">
      <div class="bar"><i></i><i></i><i></i><div class="icon" id="icon"><img src="${ORIGIN}/icon.png" alt=""></div></div>
      <div class="content"><img id="shot0" alt=""><img id="shot1" alt=""></div>
      <img id="popup" alt="">
    </div>
    <div id="ripple"></div>
    <svg id="cursor" viewBox="0 0 24 24"><path d="M3 2.5l15.5 10.2-6.9 1.2 3.9 7.4-2.9 1.5-3.9-7.5-5.7 4.6z" fill="#0f172a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>
  </div>
  ${cardHtml("intro", cards.intro, true)}${cardHtml("offline", cards.offline, false)}${cardHtml("outro", cards.outro, true)}
  <script>
  const $ = (id) => document.getElementById(id);
  async function setImg(img, src) {
    if (!src) { img.style.opacity = "0"; return; }
    if (img.dataset.src !== src) { img.dataset.src = src; img.src = src; await img.decode(); }
  }
  window.renderFrame = async (state) => {
    for (let i = 0; i < 2; i++) {
      const cap = state.captions[i];
      $("cap" + i).textContent = cap ? cap.text : "";
      $("cap" + i).style.opacity = cap ? cap.opacity : 0;
      const shot = state.shots[i];
      await setImg($("shot" + i), shot && shot.src);
      $("shot" + i).style.opacity = shot ? shot.opacity : 0;
    }
    const popup = $("popup");
    await setImg(popup, state.popup && state.popup.src);
    popup.style.opacity = state.popup ? state.popup.opacity : 0;
    popup.style.transform = state.popup ? "translateY(" + (1 - state.popup.opacity) * -10 + "px)" : "";
    $("icon").classList.toggle("active", state.iconActive);
    const c = state.camera;
    $("win").style.transform = "translate(" + c.tx + "px," + c.ty + "px) scale(" + c.s + ")";
    const cursor = $("cursor");
    cursor.style.opacity = state.cursor.opacity;
    cursor.style.transform = "translate(" + (state.cursor.x - 3) + "px," + (state.cursor.y - 3) + "px) scale(" + (state.cursor.pressed ? 0.86 : 1) + ")";
    const ripple = $("ripple");
    if (state.ripple) {
      const r = 12 + 30 * state.ripple.progress;
      Object.assign(ripple.style, { display: "block", left: state.ripple.x - r + "px", top: state.ripple.y - r + "px", width: 2 * r + "px", height: 2 * r + "px", opacity: 1 - state.ripple.progress });
    } else ripple.style.display = "none";
    for (const card of document.querySelectorAll(".card")) {
      const found = state.cards.find((item) => "card-" + item.id === card.id);
      card.style.opacity = found ? found.opacity : 0;
      card.style.visibility = found ? "visible" : "hidden";
      card.querySelector(".inner").style.transform = "translateY(" + (found ? (1 - found.opacity) * 18 : 0) + "px)";
    }
  };
  </script></body></html>`;
}

/** Serves the stage, fonts, icon and raw frames from disk under a fake origin. */
async function stagePage(page: Page, html: string, rawDir: string): Promise<void> {
  const types: Record<string, string> = { ".png": "image/png", ".woff2": "font/woff2" };
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path === "/") return route.fulfill({ body: html, contentType: "text/html; charset=utf-8" });
    let file: string;
    if (path === "/icon.png") file = join(appRoot, "../../docs/icon.png");
    else if (path.startsWith("/fonts/")) file = join(appRoot, "node_modules/@fontsource", path.slice(7));
    else if (path.startsWith("/raw/")) file = join(rawDir, path.slice(5));
    else return route.fulfill({ status: 404 });
    return route.fulfill({ body: await readFile(file), contentType: types[extname(file)] ?? "application/octet-stream" });
  });
  await page.goto(`${ORIGIN}/`);
  await page.evaluate(() => document.fonts.ready);
}

/** Lays the items end to end and computes what every frame shows. */
class Timeline {
  readonly starts: number[] = [];
  readonly total: number;
  private readonly cursor: { t: number; x: number; y: number }[] = [];
  private readonly shown: { t: number; on: boolean }[] = [];
  private readonly clicks: number[] = [];
  private readonly camera: { t: number; dur: number; s: number; x: number; y: number }[] = [];

  constructor(private readonly items: Item[]) {
    let t = 0;
    for (const item of items) {
      this.starts.push(t);
      if ("scene" in item) {
        const s = item.scene;
        this.cursor.push(...s.cursor.map((e) => ({ ...e, t: e.t + t })));
        this.shown.push(...s.shown.map((e) => ({ ...e, t: e.t + t })));
        this.clicks.push(...s.clicks.map((c) => c + t));
        this.camera.push(...s.camera.map((e) => ({ ...e, t: e.t + t })));
      }
      t += "scene" in item ? item.scene.duration : item.ms;
    }
    this.total = t;
  }

  private cameraAt(t: number): Camera {
    let from: Camera = { ...REST };
    let prev: (typeof this.camera)[number] | undefined;
    const at = (key: typeof prev & object, start: Camera, time: number): Camera => {
      const p = ease((time - key.t) / key.dur);
      return { s: lerp(start.s, key.s, p), x: lerp(start.x, key.x, p), y: lerp(start.y, key.y, p) };
    };
    for (const key of this.camera) {
      if (key.t > t) break;
      if (prev) from = at(prev, from, key.t);
      prev = key;
    }
    return prev ? at(prev, from, t) : from;
  }

  private cursorAt(t: number): { x: number; y: number } {
    let i = lastIndex(this.cursor, (e) => e.t <= t);
    if (i < 0) i = 0;
    const a = this.cursor[i];
    const b = this.cursor[i + 1];
    if (!a) return { x: VIEW.width / 2, y: VIEW.height / 2 };
    if (!b || b.t - a.t > 100 || t < a.t) return a;
    const p = (t - a.t) / (b.t - a.t);
    return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) };
  }

  private shownAt(t: number): number {
    const i = lastIndex(this.shown, (e) => e.t <= t);
    const e = this.shown[i];
    if (!e) return 0;
    const before = i > 0 && (this.shown[i - 1] as { on: boolean }).on ? 1 : 0;
    const p = Math.min(1, (t - e.t) / 200);
    return lerp(before, e.on ? 1 : 0, p);
  }

  /** The scene state at global time `t`, which lies inside scene item `index` (or is clamped to it). */
  private sceneState(index: number, t: number): Omit<FrameState, "cards"> {
    const item = this.items[index] as { scene: Recording };
    const rec = item.scene;
    const start = this.starts[index] as number;
    const local = Math.min(Math.max(0, t - start), rec.duration);
    const frame = (r: Recording, time: number) => (last(r.frames, (f) => f.t <= time) ?? r.frames[0])?.file ?? "";
    const shots = [{ src: `${ORIGIN}/raw/${frame(rec, local)}`, opacity: 1 }];
    const captions = [{ text: rec.caption, opacity: 1 }];
    const prev = this.items[index - 1];
    if (prev && "scene" in prev) {
      const p = ease(local / 400);
      if (prev.scene.page !== rec.page && p < 1) {
        shots.unshift({ src: `${ORIGIN}/raw/${frame(prev.scene, prev.scene.duration)}`, opacity: 1 });
        (shots[1] as { opacity: number }).opacity = p;
      }
      if (prev.scene.caption !== rec.caption && p < 1) {
        captions.unshift({ text: prev.scene.caption, opacity: 1 - p });
        (captions[1] as { opacity: number }).opacity = p;
      }
    }
    let popup: FrameState["popup"] = null;
    let openedAt = 0;
    let open: string | null = null;
    for (const e of rec.popup) {
      if (e.t > local) break;
      if (e.file && !open) openedAt = e.t;
      open = e.file;
    }
    if (open) popup = { src: `${ORIGIN}/raw/${open}`, opacity: ease((local - openedAt) / 220) };
    const camera = this.cameraAt(t);
    const { s } = camera;
    // Put the camera point at the view centre, but never let the window's edges show inside the view.
    let tx = W / 2 - WIN_LEFT - s * camera.x * K;
    let ty = VIEW_H / 2 - WIN_TOP - s * (BAR + camera.y * K);
    if (s * WIN_W >= W) tx = Math.min(-WIN_LEFT, Math.max(W - WIN_LEFT - s * WIN_W, tx));
    else tx = (W - s * WIN_W) / 2 - WIN_LEFT;
    ty = Math.min(0, Math.max(VIEW_H - WIN_TOP - s * WIN_H, ty));
    const toView = (x: number, y: number) => ({ x: WIN_LEFT + tx + s * x * K, y: WIN_TOP + ty + s * (BAR + y * K) });
    const pos = this.cursorAt(t);
    const lastClick = last(this.clicks, (c) => c <= t);
    const since = lastClick === undefined ? Infinity : t - lastClick;
    const point = toView(pos.x, pos.y);
    return {
      captions,
      shots,
      popup,
      camera: { s, tx, ty },
      cursor: { ...point, opacity: this.shownAt(t), pressed: since < 140 },
      ripple: since < 520 ? { ...point, progress: since / 520 } : null,
      iconActive: popup !== null,
    };
  }

  state(t: number): FrameState {
    const index = Math.max(0, lastIndex(this.starts, (s) => s <= t));
    const item = this.items[index] as Item;
    if ("scene" in item) return { ...this.sceneState(index, t), cards: [] };
    const local = t - (this.starts[index] as number);
    const prev = this.items[index - 1];
    const next = this.items[index + 1];
    const cards: FrameState["cards"] = [];
    if (prev && "card" in prev && local < FADE) cards.push({ id: prev.card, opacity: 1 });
    const fadeIn = prev ? ease(local / FADE) : 1;
    const fadeOut = next && "scene" in next ? 1 - ease((local - (item.ms - FADE)) / FADE) : 1;
    cards.push({ id: item.card, opacity: Math.min(fadeIn, fadeOut) });
    const usePrev = prev && "scene" in prev && (local < item.ms / 2 || !(next && "scene" in next));
    const sceneIndex = usePrev ? index - 1 : next && "scene" in next ? index + 1 : -1;
    if (sceneIndex < 0) {
      return { captions: [], shots: [], popup: null, camera: { s: 1, tx: 0, ty: 0 }, cursor: { x: 0, y: 0, opacity: 0, pressed: false }, ripple: null, cards, iconActive: false };
    }
    const at = usePrev ? (this.starts[index] as number) - 1 : (this.starts[index + 1] as number);
    return { ...this.sceneState(sceneIndex, at), cards };
  }
}

function ffmpeg(args: string[]) {
  const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))));
  });
  return { child, done };
}

const ENCODE = [
  "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high", "-g", "15", "-bf", "2", "-flags", "+cgop",
  "-vf", "scale=out_color_matrix=bt709:flags=lanczos,format=yuv420p",
  "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-an", "-movflags", "+faststart",
];

export async function renderVideo(options: {
  items: Item[];
  cards: Record<"intro" | "offline" | "outro", Card>;
  rawDir: string;
  out: string;
  poster: { out: string; at: number; title: string };
}): Promise<{ duration: number }> {
  const timeline = new Timeline(options.items);
  const html = stageHtml(options.cards);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await stagePage(page, html, options.rawDir);
    await mkdir(dirname(options.out), { recursive: true });
    const { child, done } = ffmpeg(["-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-", ...ENCODE, "-r", String(FPS), options.out]);
    const frames = Math.round((timeline.total / 1000) * FPS);
    let previous = "";
    let buffer: Buffer = Buffer.alloc(0);
    for (let i = 0; i < frames; i++) {
      const state = timeline.state((i * 1000) / FPS);
      const key = JSON.stringify(state);
      if (key !== previous) {
        await page.evaluate((s) => (window as unknown as { renderFrame: (s: FrameState) => Promise<void> }).renderFrame(s), state);
        buffer = await page.screenshot({ type: "png" });
        previous = key;
      }
      if (!child.stdin.write(buffer)) await new Promise((resolve) => child.stdin.once("drain", resolve));
    }
    child.stdin.end();
    await done;

    // YouTube thumbnail: the chosen frame with the product name in the caption band.
    const poster = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1280 / W });
    await stagePage(poster, html, options.rawDir);
    const state = timeline.state(options.poster.at);
    state.captions = [{ text: "", opacity: 1 }];
    state.cards = [];
    await poster.evaluate((s) => (window as unknown as { renderFrame: (s: FrameState) => Promise<void> }).renderFrame(s), state);
    await poster.evaluate(
      ({ src, title }) => {
        const brand = Object.assign(document.createElement("span"), { className: "brand" });
        brand.append(Object.assign(document.createElement("img"), { src, alt: "" }), title);
        (document.getElementById("cap0") as HTMLElement).replaceChildren(brand);
      },
      { src: `${ORIGIN}/icon.png`, title: options.poster.title },
    );
    await poster.addStyleTag({
      content: `.caption p { font-size: 70px; font-weight: 700; font-family: "V Inter", "V Hind", sans-serif; }
        .brand { display: flex; align-items: center; gap: 26px; } .brand img { width: 96px; height: 96px; }`,
    });
    await poster.evaluate(() => (document.querySelector(".brand img") as HTMLImageElement).decode());
    await poster.screenshot({ path: options.poster.out, type: "png" });
    return { duration: timeline.total };
  } finally {
    await browser.close();
  }
}
