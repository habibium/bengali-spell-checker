const q = new URLSearchParams(location.search);
const lang = q.get("lang") ?? "bn";
const W = innerWidth, H = innerHeight;
// Facebook crops its cover to the middle 1920x731 on desktop, so that one is set smaller.
const sizes = {
  og: { x: 64, brand: 30, h1: 104, gap: 14, row: 25, label: 250, value: 170 },
  poster: { x: 96, brand: 36, h1: 140, gap: 26, row: 33, label: 330, value: 220 },
  facebook: { x: 170, brand: 38, h1: 132, gap: 10, row: 34, label: 340, value: 230 },
}[q.get("size") ?? "poster"];
for (const [k, v] of Object.entries(sizes)) document.body.style.setProperty(`--${k}`, `${v}px`);

// Word-form counts from apps/web/src/site/benchmark.ts.
const rows = [
  [7624, { bn: "বাংলা স্পেল চেকার", en: "Bengali Spell Checker" }, { bn: "৭৬ লাখ", en: "7.6M" }],
  [3741, { bn: "Firefox-এর অভিধান", en: "Firefox dictionary" }, { bn: "৩৭ লাখ", en: "3.7M" }],
  [3565, { bn: "LibreOffice", en: "LibreOffice" }, { bn: "৩৬ লাখ", en: "3.6M" }],
  [490, { bn: "অঙ্কুর", en: "Ankur" }, { bn: "৪.৯ লাখ", en: "490K" }],
  [111, { bn: "GNU Aspell", en: "GNU Aspell" }, { bn: "১.১ লাখ", en: "111K" }],
];
const forms = "মানুষ মানুষের মানুষকে মানুষটি মানুষটাও মানুষেরা মানুষেরই মানুষগুলো মানুষগুলোকেও মানুষদের মানুষেরও মানুষজন মানুষসহ বই বইয়ের বইটি বইগুলো বইগুলোতে";
document.documentElement.lang = lang;
document.getElementById("name").textContent = rows[0][1][lang];
document.querySelector("h1").textContent = { bn: "৭৬ লাখ শব্দরূপ চেনে", en: "7.6 million word forms" }[lang];
document.querySelector("section").innerHTML = rows
  .map(([n, name, value], i) => `<div class="row${i ? "" : " us"}"><span>${name[lang]}</span><div><span class="words" lang="bn" style="--share:${n / rows[0][0]}">${forms}</span><b>${value[lang]}</b></div></div>`)
  .join("");

const words = `নদীগুলো শালিক খুলনা বোনের স্মৃতির পাতার ফুল বিশ্ববিদ্যালয় ভাত ফুচকা সন্ধ্যায় নদীতে বোন বাক্য অনুপ্রেরণা ভাষা কলম রসগোল্লা দর্শন বর্ণমালা বৃষ্টির বসন্তের নক্ষত্র সুন্দরবন ইলিশ দাদু ফুলের শাপলা রাতের বেলি ইলিশের অফিসের কদম সূর্যের ট্রেনের শিক্ষকের ইন্টারনেট ঢাকা নদীর পহেলা শীতলপাটি দোয়েলের বিজ্ঞান উচ্ছ্বাস রেডিও মুহূর্ত ভাই মেঘনা মুহূর্তগুলো চট্টগ্রাম সম্মান সাহিত্যের তরমুজ কোকিল ভিডিও স্বাচ্ছন্দ্য স্মার্টফোন জামদানি ঢাকার তারা পেয়ারা চা পাহাড় সুরমা ভাটিয়ালি সাহস মাঝি আলোকিত সংস্কৃতি মসলিন কর্ণফুলী বন্ধু আমের গোলাপ ব্যাংক নাটকের নজরুল ঈদ বনের ক্রিকেট আকাঙ্ক্ষা শিক্ষক চমচম ল্যাপটপ আলোর গান চিঠির সমুদ্রের পদ্মা ইতিহাসের মহাকাশ শিশুর চায়ের জয়নুল শব্দের ভাষায় মিষ্টি বিজ্ঞানের আকাশে কক্সবাজার বৈশাখ ভাপা লেখকের নকশিকাঁথা বাবা নৌকার কবির বিজ্ঞানী সাহিত্য কম্পিউটার বসন্ত শিক্ষার্থী গাছের ঝালমুড়ি গাছগুলো লেখা পাহাড়ে মানুষের সফটওয়্যার পরিবার চিত্রকলা কল্পনার বন্ধুর মায়ের বাঘ জোনাকি যশোর সুন্দর রোদ নদী কবিতার জ্যোৎস্না স্বপ্ন আকাশ প্রজাপতি পাসওয়ার্ড দোয়েল সকাল ফ্রিল্যান্সার পাঠক বকুল ভর্তা চিন্তাশীল মাছরাঙা কাঁঠাল ধন্যবাদ সূর্য পরিবারের মেলার কাঠবিড়ালি উৎসব পাঠশালা স্টেশন পাহাড়ের ইতিহাস উজ্জ্বল বাংলাদেশের রবীন্দ্রনাথ নৌকা কবি গণিত কম্পিউটারের সম্ভাবনা আকাশের ব্রাউজার শ্রীমঙ্গল শুভেচ্ছা মানুষ টেলিভিশন বৃষ্টি হাসির শিশু স্ক্রিনশট ভালোবাসার শীতের জোছনায় শ্রেণি ফুলগুলো গল্পের পৃথিবীর বইমেলা খাতা আলো কল্পনা বিজয় লেখক অভিনন্দন বরিশাল শিক্ষার্থীরা চিঠি খিচুড়ি বর্ষার জোছনা লিচু গানের ছড়া প্রকৃতি বিজয়ের সন্ধ্যা জানুয়ারি মেলা পাতা মুড়ি অভিধানের ভবিষ্যৎ বন্ধুরা হেমন্ত বইগুলো ভাষার বৃষ্টিতে বইয়ের বাঘের উপন্যাস শান্তি রংপুর নক্ষত্রের একতারা স্বপ্নের ক্যামেরা স্থাপত্য বগুড়া আশা চিন্তা মেঘ মেঘের শিশুরা আনন্দের অক্ষর রাজশাহী স্বাগতম পিঠার মেঘলা শব্দগুলো রিকশার শূন্য ক্রিকেটের মানুষকে বইটি আনন্দ বই বাংলাদেশ বাউল চিঁড়া চলচ্চিত্র জীবনানন্দ বিদ্যালয় উৎসবের অনুভূতি হাসি হরিণ সমুদ্র পড়া অভিধান হাসপাতাল শরতের ইনস্টাগ্রাম যমুনা প্রকৃতির ব্যবহারকারী নাটক জসীমউদ্দীন বিরিয়ানি ভালোবাসা মোবাইল ফুটবল বর্ষা ব্যাকরণ সম্মানের বানান মানুষগুলো সৌন্দর্য আম নারকেল বাবার পায়েস ট্রেন কিবোর্ড কাগজ পৃথিবী বিকেলে শিউলি একুশে গল্প রজনীগন্ধা কবিতা মা গাছ অফিস ময়মনসিংহ কৃতজ্ঞতা হুমায়ূন সিলেট ব্যবহার তারার পাঠকের চাঁদের রিকশা স্মৃতি বিকেল ভবিষ্যতের শব্দ বন ফেব্রুয়ারি সকালে চিতই পুরস্কার গ্রীষ্ম বাক্যের রাত পিঠা দই শীত রোদের লেখার ওয়েবসাইট সকালের জ্যোতির্বিজ্ঞান স্বাধীনতা কৃষ্ণচূড়া বাস শরৎ চাঁদ আলপনা কুমিল্লা নানি`.split(/\s+/);
document.fonts.load("40px Kalpurush", "ভ").then(async () => {
  await document.fonts.ready;
  const dpr = devicePixelRatio, canvas = document.getElementById("field"), c = canvas.getContext("2d");
  canvas.width = W * dpr; canvas.height = H * dpr; c.scale(dpr, dpr);
  const size = W / 44, line = size * 1.75;
  c.font = `${size}px Kalpurush`; c.fillStyle = "#fff";
  const textRects = [...document.querySelectorAll("header img, header span, h1, .row > span, .words, .row b")].map((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return el.matches("h1") ? range.getBoundingClientRect() : el.getBoundingClientRect();
  });
  const gap = size * .45;
  const free = (x, y, w) => textRects.every((b) => x > b.right + gap || x + w < b.left - gap || y - size * .85 > b.bottom || y + size * .35 < b.top);
  c.globalAlpha = .36;
  let i = 0;
  for (let r = 0; r * line < H + line; r++) {
    const y = (r + .7) * line;
    for (let x = -((r * 137) % 90); x < W;) {
      const word = words[i++ % words.length], w = c.measureText(word).width;
      if (free(x, y, w)) c.fillText(word, x, y);
      x += w + size * .65;
    }
  }
  document.body.classList.add("ready");
});
