const W = innerWidth, H = innerHeight, dpr = devicePixelRatio;
let seed = 11;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const wave = (freqs) => {
  const phase = freqs.map(() => rand() * 2 * Math.PI);
  const norm = freqs.reduce((s, _, i) => s + 1 / (i + 1), 0);
  return (x) => freqs.reduce((s, f, i) => s + Math.sin(x * f + phase[i]) / (i + 1), 0) / norm;
};
const smooth = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
const layer = () => {
  const c = Object.assign(document.createElement("canvas"), { width: W * dpr, height: H * dpr });
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  return [c, g];
};

const sky = document.querySelector(".sky");
Object.assign(sky, { width: W * dpr, height: H * dpr });
const ctx = sky.getContext("2d");
ctx.scale(dpr, dpr);

// Rays rise from a bright green lower edge and fade through teal into violet, like a real auroral curtain.
function curtain({ base, rise, height, alpha, top }) {
  const edge = wave([1.3, 3.1, 7.7]), fold = wave([5, 13, 31]), tall = wave([2.3, 6.1]);
  const [rays, g] = layer();
  for (let x = 0; x < W; x++) {
    const t = x / W;
    const y = H * (base - rise * (1 - (1 - t) ** 2) + 0.045 * edge(t * 6));
    const h = H * height * (0.6 + 0.4 * tall(t * 5));
    const b = alpha * (0.25 + 0.75 * ((fold(t * 7) + 1) / 2) ** 2) * (0.3 + 0.7 * smooth(0, 0.5, t)) * (1 - 0.8 * smooth(0.72, 1, t)) * (0.7 + 0.5 * rand());
    const grad = g.createLinearGradient(0, y + H * 0.03, 0, y - h);
    grad.addColorStop(0, "rgba(110, 255, 180, 0)");
    grad.addColorStop(0.06, `rgba(120, 255, 175, ${b})`);
    grad.addColorStop(0.22, `rgba(40, 215, 150, ${b * 0.7})`);
    grad.addColorStop(0.5, `rgba(35, 150, 190, ${b * 0.4})`);
    grad.addColorStop(0.78, `rgba(${top}, ${b * 0.3})`);
    grad.addColorStop(1, `rgba(${top}, 0)`);
    g.fillStyle = grad;
    g.fillRect(x, y - h, 1, h + H * 0.03);
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.filter = `blur(${H * 0.14}px)`;
  ctx.drawImage(rays, 0, 0, W, H);
  ctx.filter = `blur(${H * 0.04}px)`;
  ctx.drawImage(rays, 0, 0, W, H);
  ctx.filter = "blur(1.2px)";
  ctx.drawImage(rays, 0, 0, W, H);
  ctx.filter = "none";
  ctx.globalCompositeOperation = "source-over";
}
curtain({ base: 0.84, rise: 0.46, height: 0.5, alpha: 0.4, top: "190, 70, 170" });
curtain({ base: 1.04, rise: 0.58, height: 0.7, alpha: 0.85, top: "130, 80, 230" });

const [noise, n] = layer();
n.setTransform(1, 0, 0, 1, 0, 0);
const img = n.createImageData(W * dpr, H * dpr);
for (let i = 0; i < img.data.length; i += 4) {
  const v = rand() * 255;
  img.data.set([v, v, v, 255], i);
}
n.putImageData(img, 0, 0);
ctx.globalCompositeOperation = "overlay";
ctx.globalAlpha = 0.22;
ctx.drawImage(noise, 0, 0, W, H);
ctx.globalCompositeOperation = "source-over";
ctx.globalAlpha = 0.018;
ctx.drawImage(noise, 0, 0, W, H);
