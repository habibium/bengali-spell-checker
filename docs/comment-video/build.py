# Writes compositions/ and index.html. Times are frames at 30 fps, local to each scene.
import json, pathlib, random

HERE = pathlib.Path(__file__).parent
F = lambda n: round(n / 30, 4)
BN = "U+0951-0952,U+0964-0965,U+0980-09FE,U+200C-200D,U+25CC"
FONT = f"""@font-face{{font-family:"Tiro Bangla";src:url("assets/fonts/tiro-bangla-latin-400-normal.woff2")}}
@font-face{{font-family:"Tiro Bangla";src:url("assets/fonts/tiro-bangla-bengali-400-normal.woff2");unicode-range:{BN}}}
@font-face{{font-family:"Anek Bangla";src:url("assets/fonts/anek-bangla-latin-wght-normal.woff2");font-weight:100 800}}
@font-face{{font-family:"Anek Bangla";src:url("assets/fonts/anek-bangla-bengali-wght-normal.woff2");font-weight:100 800;unicode-range:{BN}}}
@font-face{{font-family:"Kalpurush";src:url("assets/fonts/Kalpurush.woff2")}}"""
WAVE = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='14'%3E%3Cpath d='M0 7q7-10 14 0t14 0' fill='none' stroke='%23e0241f' stroke-width='4.5'/%3E%3C/svg%3E\")"
BASE = f"""#root{{position:absolute;inset:0;overflow:hidden;font-family:"Anek Bangla",sans-serif;word-spacing:.06em;color:#0b0f0d}}
.w{{display:inline-block;white-space:pre}}
.fx{{display:inline-grid;position:relative;vertical-align:baseline}}
.fx>b{{grid-area:1/1;font-weight:inherit;white-space:nowrap}}
.fx>.ok{{color:#0a8a4f}}
.fx>i{{position:absolute;left:0;right:0;bottom:-.02em;height:14px;background:{WAVE} 0 0/28px 14px repeat-x}}"""
CURSOR = '<svg class="cur" id="{id}" viewBox="0 0 24 24"><path d="M4 2l15.5 11.2-6.9 1.1 4 7.3-3 1.6-3.9-7.4L4 20.6z" fill="#0b0f0d" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
JS = """const words=(s,at)=>tl.fromTo(s+" .w",{opacity:0,filter:"blur(12px)"},{opacity:1,filter:"blur(0px)",duration:.2,ease:"power3.out",stagger:.06},at/30);
const pop=(s,at,o="0% 0%")=>tl.fromTo(s,{opacity:0,scale:.7,y:50,transformOrigin:o},{opacity:1,scale:1,y:0,duration:.32,ease:"back.out(1.7)"},at/30);
const wave=(id,at)=>tl.fromTo(`#${id}>i`,{clipPath:"inset(-4px 100% -4px 0)"},{clipPath:"inset(-4px 0% -4px 0)",duration:.2,ease:"power2.out"},at/30);
const fix=(id,at)=>{const t=at/30;tl.to(`#${id}>.bad`,{opacity:0,duration:.04},t);tl.to(`#${id}>i`,{opacity:0,duration:.04},t);tl.fromTo(`#${id}>.ok`,{opacity:0,y:26,scale:.9},{opacity:1,y:0,scale:1,duration:.28,ease:"back.out(2.4)"},t);};
const press=(c,at)=>{tl.to(c,{scale:.8,duration:.05,transformOrigin:"0 0"},at/30-.05).to(c,{scale:1,duration:.12,ease:"power2.out"},at/30);};
const move=(c,x,y,at,d)=>tl.to(c,{x,y,duration:d/30,ease:"power3.inOut"},(at-d)/30);"""


def w(text):
    return " ".join(f'<span class="w">{x}</span>' for x in text.split(" "))


def fx(i, bad, ok):
    return f'<span class="fx" id="{i}"><b class="bad">{bad}</b><b class="ok">{ok}</b><i></i></span>'


def scene(name, css, html, js, head=""):
    (HERE / f"compositions/{name}.html").write_text(f"""<template>
<style>
{FONT}
{BASE}
{css}
</style>
<div id="root" data-composition-id="{name}" data-width="1080" data-height="1920">
{html}
</div>
{head}<script>
(()=>{{
const tl=gsap.timeline({{paused:true}});
{JS}
{js}
window.__timelines["{name}"]=tl;
}})();
</script>
</template>
""")


def avatar(kind, size=112):
    """Made-up people, drawn."""
    bg, art = {
        "mokbul": ("#ff5d8f", '<circle cx="50" cy="104" r="42" fill="#f4e04d"/><path d="M34 76h32v16H34z" fill="#b5764a"/><ellipse cx="50" cy="52" rx="23" ry="28" fill="#c98a5a"/><path d="M24 50c-4-34 16-40 30-37 18-6 27 14 21 37-4-14-9-20-14-22-12 6-26 4-31 1-3 6-5 12-6 21z" fill="#17120f"/><path d="M29 46h18v9q-9 8-18 0zM53 46h18v9q-9 8-18 0zM46 48h8" fill="#101010" stroke="#101010" stroke-width="2.5"/><path d="M33 49l8 0" stroke="#7fd3ff" stroke-width="2.5"/><path d="M41 68q10 7 19-1" stroke="#5e2f1a" stroke-width="3" fill="none"/><path d="M16 22c-5-7 6-12 7-3 2-9 13-3 7 4l-7 7zM78 18c-4-6 5-10 6-3 2-7 11-2 6 4l-6 6z" fill="#fff"/>'),
        "police": ("#2f4b7c", '<circle cx="50" cy="106" r="42" fill="#e9eef5"/><path d="M50 74l-7 10 7 24 7-24z" fill="#b3261e"/><ellipse cx="50" cy="50" rx="22" ry="27" fill="#b77b4e"/><path d="M27 46c0-28 46-28 46 0-5-9-9-12-23-12s-18 3-23 12z" fill="#8f8f8f"/><circle cx="40" cy="50" r="9" fill="#ffffff44" stroke="#1b1b1b" stroke-width="3"/><circle cx="60" cy="50" r="9" fill="#ffffff44" stroke="#1b1b1b" stroke-width="3"/><path d="M49 50h2M42 68q8-5 16 0" stroke="#1b1b1b" stroke-width="3" fill="none"/>'),
        "girl": ("#13a38b", '<circle cx="50" cy="108" r="42" fill="#f07f3c"/><path d="M20 92C14 40 30 14 50 14s36 26 30 78z" fill="#1c1412"/><ellipse cx="50" cy="52" rx="20" ry="25" fill="#d79a6b"/><path d="M30 46c4-16 12-20 22-22 10 4 16 10 18 22-10-3-14-8-17-14-4 8-12 12-23 14z" fill="#1c1412"/><circle cx="42" cy="53" r="2.6"/><circle cx="58" cy="53" r="2.6"/><path d="M43 64q7 6 14 0" stroke="#7a2e22" stroke-width="3" fill="none"/>'),
        "aunty": ("#8e44ad", '<circle cx="50" cy="106" r="44" fill="#f6b93b"/><path d="M18 96C16 34 34 14 50 14s34 20 32 82z" fill="#d63384"/><ellipse cx="50" cy="54" rx="19" ry="24" fill="#c68a5c"/><circle cx="42" cy="54" r="2.6"/><circle cx="58" cy="54" r="2.6"/><path d="M43 67h14" stroke="#7a2e22" stroke-width="3"/>'),
        "shop": ("#111", '<path d="M38 22c2 8 22 8 24 0l8 4-5 20 13 38H22l13-38-5-20z" fill="#ff4f9a"/><path d="M36 48h28" stroke="#fff" stroke-width="3"/><text x="50" y="97" font-size="11" text-anchor="middle" fill="#fff" font-family="Anek Bangla">FASHION</text>'),
        "ghotok": ("#c0392b", '<circle cx="50" cy="106" r="43" fill="#fff"/><ellipse cx="50" cy="52" rx="22" ry="26" fill="#a86f45"/><path d="M28 40c2-22 42-22 44 0z" fill="#fff"/><path d="M33 66c6 26 28 26 34 0-8 7-26 7-34 0z" fill="#e8e8e8"/><circle cx="42" cy="51" r="2.6"/><circle cx="58" cy="51" r="2.6"/><path d="M40 61q10-6 20 0" stroke="#ddd" stroke-width="5" fill="none"/>'),
        "uncle": ("#ff9f1c", '<circle cx="50" cy="108" r="44" fill="#2a9d8f"/><path d="M28 92l22 12 22-12" stroke="#fff" stroke-width="4" fill="none"/><ellipse cx="50" cy="50" rx="25" ry="28" fill="#b98055"/><path d="M25 46c-2 8 0 14 2 18M75 46c2 8 0 14-2 18" stroke="#444" stroke-width="7" fill="none"/><circle cx="39" cy="48" r="10" fill="#222"/><circle cx="61" cy="48" r="10" fill="#222"/><path d="M48 47h4" stroke="#222" stroke-width="4"/><path d="M36 64q14-9 28 0-14 5-28 0z" fill="#333"/><path d="M42 71q8 5 16 0" stroke="#6b3a22" stroke-width="3" fill="none"/>'),
        "sad": ("#6c7ae0", '<circle cx="50" cy="108" r="42" fill="#c9d1ff"/><path d="M22 96C12 44 28 12 50 12s38 32 28 84z" fill="#3b2314"/><ellipse cx="50" cy="52" rx="20" ry="25" fill="#e0ab7e"/><path d="M29 48c2-22 14-28 24-28 12 2 18 14 18 28-12-2-20-10-22-18-2 10-10 16-20 18z" fill="#3b2314"/><path d="M37 52q5 4 10 0M53 52q5 4 10 0" stroke="#222" stroke-width="3" fill="none"/><path d="M60 57q5 9 0 12-5-3 0-12z" fill="#5cc8ff"/><path d="M43 69q7-6 14 0" stroke="#7a2e22" stroke-width="3" fill="none"/>'),
        "angry": ("#3a3a3a", '<circle cx="50" cy="106" r="42" fill="#111"/><ellipse cx="50" cy="52" rx="23" ry="27" fill="#d1573d"/><path d="M26 44c0-30 48-30 48 0l-7-9-6 6-7-8-7 8-7-7-6 8z" fill="#17120f"/><path d="M34 44l12 6M66 44l-12 6" stroke="#111" stroke-width="5"/><circle cx="42" cy="54" r="3"/><circle cx="58" cy="54" r="3"/><path d="M40 70h20M44 66v8M50 66v8M56 66v8" stroke="#fff" stroke-width="3"/>'),
        "nkh": ("#19b5a5", '<circle cx="50" cy="106" r="42" fill="#fff"/><path d="M14 100h72" stroke="#e63946" stroke-width="9"/><ellipse cx="50" cy="54" rx="22" ry="26" fill="#9c6640"/><path d="M26 44c2-24 46-24 48 0z" fill="#e63946"/><path d="M60 40h28q-4 9-20 7z" fill="#b5242f"/><circle cx="42" cy="54" r="2.8"/><circle cx="58" cy="54" r="2.8"/><path d="M40 65q10 11 20 0z" fill="#fff" stroke="#4a2412" stroke-width="2"/>'),
        "us": ("#fff", ""),
    }[kind]
    inner = '<image href="assets/icons/logo.png" x="14" y="14" width="72" height="72"/>' if kind == "us" else art
    return f'<svg class="av" style="width:{size}px;height:{size}px;background:{bg}" viewBox="0 0 100 100">{inner}</svg>'


UI = """.av{flex:none;border-radius:50%;overflow:hidden}
.c{display:flex;gap:20px;align-items:flex-start}
.c .bub{background:#eef0f3;border-radius:38px;padding:18px 34px 20px}
.c .bub b.n{display:block;font-weight:700;font-size:42px;line-height:1.3}
.c .bub p{font-size:68px;line-height:1.35;font-weight:450;white-space:nowrap}
.c small{display:block;margin:6px 0 0 34px;font-size:34px;color:#5b6470;font-weight:600}
.cur{position:absolute;left:0;top:0;width:92px;z-index:50}"""


def comment(i, who, name, text, extra="", size=112):
    return f'<div class="c" id="{i}" {extra}>{avatar(who, size)}<div><div class="bub"><b class="n">{name}</b><p>{text}</p></div><small>লাইক &nbsp; রিপ্লাই</small></div></div>'


# 1. The group: the post, the comments, the rewind, the fix. 482 frames.
lights = "".join(f'<circle cx="{40 + n * 62}" cy="{34 + 20 * (n % 2)}" r="8" fill="{["#ffe27a", "#fff"][n % 2]}"/>' for n in range(17))
garland = "".join(f'<circle cx="{n * 38}" cy="{100 + 46 * abs(((n % 8) - 4) / 4) ** 2 * -1 + 46:.0f}" r="21" fill="{["#ff8a00", "#ffb300", "#f45b00"][n % 3]}"/>' for n in range(30))
chair = lambda x: f'<g transform="translate({x} 150)"><path d="M10 0h150l14 170H-4z" fill="#d4a017"/><path d="M26 16h118l8 130H18z" fill="#b3123a"/><path d="M-14 170h198v44H-14z" fill="#d4a017"/><path d="M0 214h24v60H0zM146 214h24v60h-24z" fill="#a87d10"/><circle cx="85" cy="-8" r="24" fill="#d4a017"/></g>'
cover = f'<svg id="gr-cover" viewBox="0 0 1080 430" preserveAspectRatio="xMidYMid slice"><rect width="1080" height="430" fill="#8c0f2f"/>' + "".join(f'<path d="M{n * 120} 0h60v430h-60z" fill="#7a0b27"/>' for n in range(9)) + f'{garland}{lights}{chair(320)}{chair(590)}<rect y="400" width="1080" height="30" fill="#4d0718"/></svg>'
post_text = 'চাই। লম্বা, ভদ্র, রান্না জানা,'
scene("group", UI + """
#root{background:#e9ebee}
#gr-page{position:absolute;left:0;top:0;width:1080px;height:3000px}
#gr-head{position:absolute;inset:0 0 auto;background:#fff;height:1010px}
#gr-bar{height:130px;display:flex;align-items:center;gap:28px;padding:0 44px;font-size:42px;font-weight:600}
#gr-bar span{flex:1;height:76px;border-radius:38px;background:#eef0f3;color:#6a7480;padding:12px 38px;font-weight:450;font-size:38px}
#gr-cover{display:block;width:1080px;height:430px}
#gr-name{font-size:66px;font-weight:750;line-height:1.15;padding:34px 44px 0;letter-spacing:-.01em}
#gr-meta{font-size:40px;color:#5b6470;padding:12px 44px 0;font-weight:500}
#gr-meta b{display:block;color:#0b0f0d;font-weight:700;font-size:46px;margin-top:6px}
.card{position:absolute;left:0;width:1080px;background:#fff}
#gr-post{top:1034px;padding:34px 44px 0}
.who{display:flex;gap:24px;align-items:center}
.who b{font-size:46px;font-weight:700;display:block;line-height:1.2}
.who span{font-size:34px;color:#5b6470}
.txt{font-size:80px;line-height:1.38;font-weight:500;padding:22px 0 26px;letter-spacing:-.005em}
.acts{display:flex;justify-content:space-between;align-items:center;border-top:2px solid #dfe3e8;padding:18px 6px;font-size:38px;color:#5b6470;font-weight:600}
#gr-re{display:grid;color:#0b0f0d}
#gr-e1,#gr-e2{grid-area:1/1}
#gr-list{position:absolute;left:0;top:1548px;width:1080px;height:1700px;background:#fff}
#gr-list .c{position:absolute;left:44px;margin-top:34px}
#gr-shade{position:absolute;inset:0;background:#0b0f0dcc}
#gr-modal{position:absolute;left:36px;top:460px;width:1008px;background:#fff;border-radius:36px;padding:0 44px 44px;box-shadow:0 60px 140px rgb(0 0 0/.4)}
#gr-modal h2{font-size:52px;text-align:center;border-bottom:2px solid #dfe3e8;padding:30px 0;margin:0 -44px 34px;font-weight:750}
#gr-modal .txt{font-size:92px;padding:34px 0 64px}
#gr-btn{background:#0866ff;color:#fff;text-align:center;font-size:50px;font-weight:700;border-radius:20px;padding:20px}
.menu{position:absolute;z-index:20;background:#fff;border-radius:26px;box-shadow:0 0 0 2px #d5dadf,0 40px 90px rgb(0 0 0/.35);padding:14px;width:430px}
.menu p{font-size:60px;padding:10px 28px;border-radius:16px;font-weight:600;line-height:1.35}
.menu p:first-child{background:#e6f6ed}
.menu hr{border:0;border-top:2px solid #dfe3e8;margin:10px 14px}
.menu small{display:block;font-size:36px;color:#5b6470;padding:6px 28px}
#gr-rw{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff}
#gr-rw svg{width:300px}""",
f"""<div id="gr-page">
<div id="gr-head"><div id="gr-bar">‹ <span>এই গ্রুপে খুঁজুন</span></div>{cover}<p id="gr-name">শেষ ভরসা ম্যারেজ মিডিয়া (Official)</p><p id="gr-meta">প্রাইভেট গ্রুপ · ৪ লাখ সদস্য<b>সফল বিয়ে: ১টি (অ্যাডমিনের)</b></p></div>
<div class="card" id="gr-post"><div class="who">{avatar("mokbul", 124)}<p><b>ড্রিম বয় মকবুল</b><span>এইমাত্র · গ্রুপের সবাই</span></p></div>
<p class="txt">{fx("gr-p1", '<span id="gr-zoom">পাএি</span>', "পাত্রী")} {post_text} {fx("gr-p2", "উচ্চশিক্ষীত।", "উচ্চশিক্ষিত।")}</p>
<div class="acts"><span id="gr-re"><span id="gr-e1">😂😂 <b id="gr-n">৩</b></span><span id="gr-e2">❤️👍 <b>১২</b></span></span><span>কমেন্ট</span><span>শেয়ার</span></div></div>
<div id="gr-list">
{comment("gr-c1", "police", "শফিক স্যার", "আপনার বানানে ভূল আছে।", 'style="top:0"')}
{comment("gr-c2", "girl", "তাসনিম জাহান", "আপনার ভূল বানান ভুল।", 'style="top:240px;left:100px"', 92)}
{comment("gr-c3", "aunty", "কুলসুম আপা", "প্রাইস প্লিজ।", 'style="top:480px"')}
{comment("gr-c4", "shop", "রেজওয়ানা ফ্যাশন হাউস", "ইনবক্সে আসুন আপু।", 'style="top:720px;left:100px"', 92)}
{comment("gr-c5", "ghotok", "ঘটক আজিজ ভাই", "বায়োডাটা দিন।", 'style="top:0"')}
</div></div>
<div id="gr-shade"></div>
<div id="gr-rw"><svg viewBox="0 0 100 60" fill="#fff"><path d="M48 4v52L6 30zM94 4v52L52 30z"/></svg></div>
<div id="gr-modal"><h2>পোস্ট তৈরি করুন</h2><div class="who">{avatar("mokbul", 124)}<p><b>ড্রিম বয় মকবুল</b><span>শেষ ভরসা ম্যারেজ মিডিয়া</span></p></div>
<p class="txt">{fx("gr-m1", "পাএি", "পাত্রী")} {post_text} {fx("gr-m2", "উচ্চশিক্ষীত।", "উচ্চশিক্ষিত।")}</p><div id="gr-btn">পোস্ট করুন</div></div>
<div class="menu" data-layout-ignore id="gr-menu1" style="left:80px;top:930px"><p>পাত্রী</p><p>পাখি</p><hr><small>এড়িয়ে যান</small><small>অভিধানে যোগ করুন</small></div>
<div class="menu" data-layout-ignore id="gr-menu2" style="left:80px;top:1184px;width:520px"><p>উচ্চশিক্ষিত</p><hr><small>এড়িয়ে যান</small><small>অভিধানে যোগ করুন</small></div>
{CURSOR.format(id="gr-cur")}""",
"""const P="#gr-page",O={transformOrigin:"0 0"};
tl.set("#gr-shade,#gr-modal,#gr-menu1,#gr-menu2,#gr-rw,#gr-e2,#gr-c1,#gr-c2,#gr-c3,#gr-c4,#gr-c5,#gr-page .fx>i,#gr-page .ok,#gr-modal .ok",{opacity:0},0);
tl.fromTo("#gr-post",{y:90},{y:0,duration:.5,ease:"power4.out"},0);
tl.fromTo("#gr-cur",{x:1200,y:1700},{x:1200,y:1700,duration:.01},0);
tl.fromTo(P,{x:0,y:0,scale:1,...O},{y:-560,duration:.6,ease:"power3.inOut"},58/30);
tl.to(P,{scale:3.6,x:-90,y:-3420,duration:.42,ease:"power4.inOut"},86/30);
tl.to(P,{scale:1,x:0,y:-1030,duration:.4,ease:"power4.inOut"},130/30);
pop("#gr-c1",144);pop("#gr-c2",178);pop("#gr-c3",208);pop("#gr-c4",226);
const n={v:3},bn=x=>String(Math.round(x)).replace(/\\d/g,d=>"০১২৩৪৫৬৭৮৯"[d]);
tl.to(n,{v:847,duration:3.6,ease:"power2.in",onUpdate:()=>{document.getElementById("gr-n").textContent=bn(n.v)}},150/30);
["#gr-c4","#gr-c3","#gr-c2","#gr-c1"].forEach((s,k)=>tl.to(s,{opacity:0,scale:.6,y:70,duration:.1,ease:"power2.in"},(268+k*3)/30));
tl.to("#gr-rw",{opacity:1,duration:.06},266/30).fromTo("#gr-rw svg",{x:120},{x:-120,duration:.55,ease:"none"},266/30).to("#gr-rw",{opacity:0,duration:.08},282/30);
tl.to("#gr-shade",{opacity:1,duration:.12},264/30);
tl.fromTo("#gr-modal",{opacity:0,y:500},{opacity:1,y:0,duration:.4,ease:"power4.out"},280/30);
wave("gr-m1",318);wave("gr-m2",338);
tl.set("#gr-cur",{x:1100,y:1500},340/30);move("#gr-cur",250,990,392,34);
pop("#gr-menu1",374);press("#gr-cur",396);fix("gr-m1",396);tl.to("#gr-menu1",{opacity:0,duration:.06},397/30);
pop("#gr-menu2",400);move("#gr-cur",330,1250,412,14);press("#gr-cur",413);fix("gr-m2",413);tl.to("#gr-menu2",{opacity:0,duration:.06},414/30);
move("#gr-cur",560,1290,432,14);press("#gr-cur",434);tl.to("#gr-btn",{scale:.96,duration:.05},433/30).to("#gr-btn",{scale:1,duration:.1},435/30);
tl.set("#gr-page .bad",{opacity:0},430/30);tl.set("#gr-page .ok",{opacity:1,color:"#0b0f0d"},430/30);tl.set("#gr-e1",{opacity:0},430/30);tl.set("#gr-e2",{opacity:1},430/30);
tl.to("#gr-modal",{y:-1700,duration:.3,ease:"power3.in"},437/30);tl.to("#gr-shade",{opacity:0,duration:.2},440/30);tl.to("#gr-cur",{x:1200,y:1500,duration:.3,ease:"power2.in"},440/30);
pop("#gr-c5",450);""")


# 2. Three famous lines, fixed as they fly past. 173 frames: 45, 30, 98.
def rolling(i, start, length, bg, who, name, text, extra=""):
    return f'<div class="clip rl" id="rl-{i}" data-start="{F(start)}" data-duration="{F(length)}" data-track-index="1" style="background:{bg}"><div class="big" id="rl-b{i}"><div class="who">{avatar(who, 132)}<b>{name}</b></div><p>{text}</p></div>{extra}</div>'


BIG = """.rl{position:absolute;inset:0}
.big{position:absolute;left:56px;top:520px;width:968px;background:#fff;border-radius:56px;padding:44px 52px 56px;box-shadow:0 50px 120px rgb(0 0 0/.28)}
.big .who{display:flex;gap:28px;align-items:center;font-size:52px}
.big p{font-size:112px;line-height:1.32;font-weight:600;padding-top:26px;letter-spacing:-.01em}
.tick{position:absolute;left:56px;width:968px;font-size:92px;line-height:1.2;white-space:nowrap;font-weight:700;color:#fff;display:flex;align-items:center;gap:36px}
.tick svg{width:120px;height:120px;flex:none}"""
yes = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#fff"/><path d="M6.5 12.5l3.7 3.7 7.3-8" stroke="#0a8a4f" stroke-width="3" fill="none"/></svg>'
wait = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#fff"/><path d="M12 5.5V12l4.5 3" stroke="#c62828" stroke-width="2.6" fill="none"/></svg>'
scene("roll", UI + BIG,
rolling(1, 0, 45, "#2456d6", "sad", "স্যাড গার্ল নুসরাত", f'{fx("rl-a", "আসকে", "আজকে")} আমার মন {fx("rl-b", "বালো", "ভালো")} নেই')
+ rolling(2, 45, 30, "#c62828", "angry", "রাগী রাকিব", f'এর জন্য {fx("rl-c", "চড়ম", "চরম")} {fx("rl-d", "মুল্য", "মূল্য")} দিতে হবে')
+ rolling(3, 75, 98, "#0b7a4b", "nkh", "নোয়াখাইল্যা পোলা", f'{fx("rl-e", "নোয়াখালি", "নোয়াখালী")} বিভাগ চাই', f'<div class="tick" id="rl-t1" style="top:1100px">{yes}<span>বানান হয়েছে</span></div><div class="tick" id="rl-t2" style="top:1250px">{wait}<span>বিভাগ এখনো হয়নি</span></div>')
+ CURSOR.format(id="rl-cur"),
"""tl.set(".fx>.ok",{opacity:0},0);
[[1,0],[2,45],[3,75]].forEach(([n,at],k)=>tl.fromTo("#rl-b"+n,{y:k?420:260,rotation:k%2?4:-4},{y:0,rotation:0,duration:.28,ease:"back.out(1.5)"},at/30));
wave("rl-a",5);wave("rl-b",8);wave("rl-c",48);wave("rl-d",50);wave("rl-e",82);
tl.fromTo("#rl-cur",{x:900,y:1300},{x:240,y:880,duration:.34,ease:"power3.out"},2/30);
press("#rl-cur",16);fix("rl-a",16);move("#rl-cur",230,1030,26,8);press("#rl-cur",27);fix("rl-b",27);
move("#rl-cur",560,880,56,14);press("#rl-cur",57);fix("rl-c",57);move("#rl-cur",850,880,63,5);press("#rl-cur",64);fix("rl-d",64);
move("#rl-cur",330,880,92,14);press("#rl-cur",94);fix("rl-e",94);tl.to("#rl-cur",{x:1200,y:1500,duration:.4,ease:"power2.in"},100/30);
pop("#rl-t1",108);pop("#rl-t2",134);""")

# 3. A real vegetable. 95 frames.
random.seed(7)
bumps = "".join(f'<ellipse cx="{x + random.randint(-7, 7)}" cy="{y + random.randint(-4, 4)}" rx="{random.randint(13, 21)}" ry="{random.randint(8, 12)}" fill="{random.choice(["#7cc242", "#8fd04f", "#6bb236"])}" transform="rotate({random.randint(-14, 14)} {x} {y})"/>' for y in range(52, 250, 24) for x in range(70, 760, 42) if ((x - 415) / 385) ** 2 + ((y - 150) / 112) ** 2 < .84)
korola = f'<svg id="kr-veg" viewBox="0 0 860 300"><path d="M12 150C70 60 200 30 400 32s330 34 400 112c6 8 6 16-2 22-80 74-220 104-400 104S70 240 12 150z" fill="#4f9427"/>{bumps}<path d="M800 146c22-4 36-16 48-34" stroke="#3d7520" stroke-width="16" fill="none" stroke-linecap="round"/></svg>'
scene("korola", UI + BIG + """
#root{background:#f7c51e}
#kr-vegw{position:absolute;left:90px;top:980px;width:900px;transform-origin:50% 50%}
#kr-veg{width:900px;display:block;filter:drop-shadow(0 40px 40px rgb(80 50 0/.35))}
#kr-ok{position:absolute;left:56px;top:350px;font-size:96px;font-weight:750}
#kr-tag{position:absolute;left:560px;top:1300px;background:#fff;border-radius:18px;font-size:60px;font-weight:700;padding:16px 36px;box-shadow:0 20px 50px rgb(80 50 0/.3);transform-origin:20% 0}""",
f"""<p id="kr-ok">{w("এটা ঠিক আছে")}</p><div class="big" id="kr-b"><div class="who">{avatar("uncle", 132)}<b>চিল আংকেল</b></div><p>রাগ করলা?</p></div>
<div id="kr-vegw">{korola}</div><div id="kr-tag">প্রাইস ইনবক্সে</div>""",
"""tl.fromTo("#kr-b",{y:300,scale:.9},{y:0,scale:1,duration:.35,ease:"back.out(1.6)"},0);words("#kr-ok",11);
tl.fromTo("#kr-vegw",{x:1200,rotation:380},{x:0,rotation:-8,duration:.85,ease:"back.out(1.1)"},36/30);
tl.fromTo("#kr-tag",{opacity:0,rotation:-40,scale:.5},{opacity:1,rotation:7,scale:1,duration:.6,ease:"elastic.out(1,.5)"},64/30);""")

# 4. Names, then English words. 8 x 14 frames.
ADV = {"মকবুল": 2322, "নুসরাত": 2494, "কাঁটাবন": 2630, "নোয়াখালী": 3321, "ইনবক্স": 2366, "স্ক্রিনশট": 2629, "ইনস্টাগ্রাম": 3498, "স্ট্যাটাস": 2582}  # Kalpurush widths per 1000 px
COL = [("#8d1030", "#fff"), ("#0b4da6", "#fff"), ("#101512", "#fff"), ("#e8590c", "#fff"), ("#0a6b41", "#fff"), ("#f0a800", "#101512"), ("#d61a55", "#fff"), ("#5b2bb5", "#fff")]
burst = ""
for n, (word, adv) in enumerate(ADV.items()):
    size = min(420, 900 / adv * 1000)
    bg, ink = COL[n]
    burst += f'<div class="clip bw" id="bw-{n + 1}" data-start="{F(n * 14)}" data-duration="{F(14)}" data-track-index="1" style="background:{bg};color:{ink}"><p class="cap">{"নাম চেনে" if n < 4 else "ইংরেজিও চেনে"}</p><p class="word" id="bw-t{n + 1}" style="font-size:{size:.0f}px">{word}</p></div>\n'
scene("burst", """.bw{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.bw .cap{position:absolute;top:430px;font-size:112px;font-weight:700}
.bw .word{font-family:Kalpurush;line-height:1.5;white-space:nowrap;word-spacing:0}""", burst,
"""for(let n=0;n<8;n++)tl.fromTo("#bw-t"+(n+1),{scale:n%2?.8:1.2},{scale:1,duration:.22,ease:"expo.out"},n*14/30);""")

# 5. The race. 160 frames.
BARS = [("আমরা", 76.2, "৭৬ লাখ"), ("Firefox", 37.4, "৩৭ লাখ"), ("LibreOffice", 35.6, "৩৬ লাখ"), ("অঙ্কুর", 4.9, "৪.৯ লাখ"), ("Aspell", 1.1, "১.১ লাখ")]
rows = "".join(f'<div class="row {"us" if n == 0 else ""}"><p>{name}</p><div><i id="ch-b{n}" style="width:{value / 76.2 * 720:.0f}px"></i><b id="ch-v{n}">{label}</b></div></div>' for n, (name, value, label) in enumerate(BARS))
scene("chart", """#root{background:#0a6b41;color:#fff}
#ch-c{position:absolute;inset:0;width:1080px;height:1920px}
#ch-n{position:absolute;left:60px;top:220px;font:400 250px/1 "Tiro Bangla";letter-spacing:-.02em;white-space:nowrap}
#ch-s{position:absolute;left:66px;top:478px;font-size:92px;font-weight:600}
#ch-rows{position:absolute;left:66px;top:676px;width:960px}
.row{margin-bottom:16px;line-height:1.25}
.row p{font-size:48px;font-weight:600;opacity:.85}
.row div{display:flex;align-items:center;gap:24px;height:62px}
.row i{display:block;height:52px;background:#ffffff80;border-radius:0 10px 10px 0;transform-origin:0 50%}
.row b{font-size:48px;white-space:nowrap}
.us p{font-size:64px;opacity:1}.us div{height:112px}.us i{height:104px;background:#7ef0b4}.us b{position:absolute;left:28px;color:#06351f;font-size:64px;font-weight:750}
#ch-f{position:absolute;left:66px;top:1436px;width:940px;font-size:50px;line-height:1.35;font-weight:600;color:#c9f5dd}""",
f'<canvas id="ch-c" width="1080" height="1920"></canvas><p id="ch-n">{w("৭৬ লাখ")}</p><p id="ch-s">{w("শব্দরূপ চেনে")}</p><div id="ch-rows">{rows}</div><p id="ch-f">{w("৮টি বাংলা স্পেল চেকারের পরীক্ষায় সঠিক সাজেশনে সেরা")}</p>',
"""const c=document.getElementById("ch-c").getContext("2d"),st={y:0,a:0},all=window.FIELD_WORDS,FS=46,LH=78;let rows=[];
const place=()=>{rows=[];let i=0;c.font=FS+"px Kalpurush";for(let r=0;r<44;r++){const row=[];let x=-((r*137)%160);while(x<1100){const w=all[i++%all.length];row.push([w,x]);x+=c.measureText(w).width+26;}rows.push(row);}};
const draw=()=>{if(!place.ok){place();place.ok=document.fonts.check(FS+"px Kalpurush","ভ");}c.clearRect(0,0,1080,1920);c.font=FS+"px Kalpurush";c.fillStyle="#fff";c.globalAlpha=st.a;rows.forEach((row,r)=>{const y=r*LH+60+(1-st.y)*(r%2?-1:1)*900-st.y*(r%2?60:-60)*0;if(y<-80||y>2000)return;for(const [w,x] of row)c.fillText(w,x,y);});c.globalAlpha=1;};
document.fonts.load(FS+"px Kalpurush","ভ").then(()=>{place.ok=false;draw();});
tl.to(st,{y:1,a:.95,duration:.55,ease:"expo.out",onUpdate:draw},0);tl.to(st,{a:.13,duration:.4,ease:"power2.out",onUpdate:draw},16/30);
tl.fromTo("#ch-rows",{opacity:0},{opacity:1,duration:.2},26/30);words("#ch-n",16);words("#ch-s",22);
const V=[76.2,37.4,35.6,4.9,1.1],T=2.1;
V.forEach((v,n)=>{const d=n?T*v/76.2:T;tl.fromTo("#ch-b"+n,{scaleX:0},{scaleX:1,duration:d,ease:"none"},34/30);tl.fromTo("#ch-v"+n,{opacity:0},{opacity:1,duration:.12},34/30+d);});
tl.fromTo("#ch-b0",{backgroundColor:"#7ef0b4"},{backgroundColor:"#ffffff",duration:.08,yoyo:true,repeat:1},34/30+T);
words("#ch-f",102);draw();""", '<script src="assets/field-words.js"></script>\n')

# 6. A page in three frames. 74 frames.
SWAP = {"সন্ধ্যায়": "সন্ধায়", "শিক্ষার্থীরা": "শিক্ষার্তীরা", "চিকিৎসকের": "চিকিতসকের", "আন্তর্জাতিক": "আন্তর্জাতীক", "স্মরণে": "স্মরনে", "সরকারি": "সরকারী", "ফেব্রুয়ারি": "ফেব্রুয়ারী", "বৃষ্টি": "বৃস্টি", "রাজধানী": "রাজধানি", "প্রশাসন": "প্রশাষন", "উদ্দেশ্যে": "উদ্যেশ্যে"}
import re, unicodedata
nfc = lambda s: unicodedata.normalize("NFC", s)
swap = {nfc(k): v for k, v in SWAP.items()}
prose = [nfc(l.strip()) for l in (HERE / "../../packages/bengali-spell-checker/eval/data/correct-text.txt").open() if l.strip() and l[0] != "#"][:26]


def mark(word):
    m = re.match(r"^([\u0980-\u09ff]+)(.*)$", word)
    return f"<u>{swap[m[1]]}</u>{m[2]}" if m and m[1] in swap else word


page = " ".join(map(mark, " ".join(prose).split(" ")))
SHEET = "position:absolute;left:56px;top:640px;width:968px;height:1400px;padding:48px 52px;border-radius:36px;overflow:hidden;background:#fff;font:52px/1.62 Kalpurush;color:#333c36;word-spacing:0"
scene("speed", f"""#root{{background:#eef2ef}}
.sheet{{{SHEET}}}
.sheet u{{text-decoration:none;color:#0b0f0d}}
#sp-lit u{{text-decoration:underline wavy #e0241f 4px;text-underline-offset:12px;text-decoration-skip-ink:none}}
#sp-bar{{position:absolute;left:0;top:640px;width:1080px;height:160px;background:linear-gradient(180deg,#12b36c00,#12b36c)}}
.sp-t{{position:absolute;left:60px;font:400 170px/1.1 "Tiro Bangla";letter-spacing:-.02em;white-space:nowrap}}""",
f"""<p class="sp-t" id="sp-1" style="top:230px">{w("১০,০০০ শব্দ")}</p><p class="sp-t" id="sp-2" style="top:420px;color:#0a6b41">{w("০.১ সেকেন্ডে")}</p>
<div class="sheet" data-layout-ignore>{page}</div><div class="sheet" id="sp-lit" data-layout-ignore>{page}</div><div id="sp-bar"></div>""",
"""words("#sp-1",3);tl.fromTo("#sp-lit",{clipPath:"inset(0 0 100% 0)"},{clipPath:"inset(0 0 0% 0)",duration:.1,ease:"none"},40/30);
tl.fromTo("#sp-bar",{y:-900},{y:1400,duration:.1,ease:"none"},40/30);words("#sp-2",43);""")

# 7. Cut loose. 166 frames.
WIFI = '<path d="M12 20h.01M2 8.82a15 15 0 0 1 20 0M5 12.86a10 10 0 0 1 14 0M8.5 16.43a5 5 0 0 1 7 0"/>'
AI = '<path d="M11.02 2.81a1 1 0 0 1 1.96 0l1.05 5.56a2 2 0 0 0 1.6 1.6l5.56 1.05a1 1 0 0 1 0 1.96l-5.56 1.05a2 2 0 0 0-1.6 1.6l-1.05 5.56a1 1 0 0 1-1.96 0l-1.05-5.56a2 2 0 0 0-1.6-1.6l-5.56-1.05a1 1 0 0 1 0-1.96l5.56-1.05a2 2 0 0 0 1.6-1.6zM20 2v4M22 4h-4"/><circle cx="4" cy="20" r="2"/>'
LAPTOP = '<path d="M18 5a2 2 0 0 1 2 2v8.5l1.98 3.1A1 1 0 0 1 21.1 20H2.9a1 1 0 0 1-.86-1.4L4 15.5V7a2 2 0 0 1 2-2zM4 16h16"/>'
hung = lambda i, x, art, color, top: f'<div class="hg" id="dv-{i}" style="left:{x}px"><i id="dv-{i}-th"></i><svg id="dv-{i}-ic" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="margin-top:{top}px">{art}</svg></div>'
LINE = """.ln{position:absolute;left:0;width:1080px;height:16px;background:#101512}
.hg{position:absolute;top:776px;width:300px;transform-origin:150px 0}
.hg>i{display:block;width:7px;height:110px;margin:0 auto;background:#101512;transform-origin:50% 0}
.hg>svg{display:block;width:300px;height:300px}
.hd{position:absolute;left:60px;bottom:1180px;width:990px;font:400 128px/1.25 "Tiro Bangla";letter-spacing:-.02em}"""
scene("device", "#root{background:#fff}" + LINE,
f"""<div class="ln" style="top:760px"></div>
<p class="hd" id="dv-h1" style="color:#0a6b41">{w("সব লেখা আপনার ডিভাইসেই")}</p><p class="hd" id="dv-h2">{w("ইন্টারনেট লাগে না")}</p><p class="hd" id="dv-h3">{w("এআই-ও লাগে না")}</p>
{hung("wifi", 40, WIFI, "#101512", -54)}{hung("ai", 390, AI, "#101512", -24)}{hung("dev", 740, LAPTOP, "#0a6b41", -56)}""",
"""[["wifi",2],["ai",5],["dev",8]].forEach(([n,f],k)=>tl.fromTo("#dv-"+n,{rotation:k%2?22:-22},{rotation:0,duration:1.3,ease:"elastic.out(1,.4)"},f/30));
const out=(s,f)=>tl.to(s,{opacity:0,filter:"blur(8px)",duration:.12},f/30);
const cut=(n,f,d)=>{tl.to(`#dv-${n}-th`,{scaleY:.28,duration:.3,ease:"back.out(3)"},f/30);tl.to(`#dv-${n}-ic`,{y:1200,rotation:d,duration:.65,ease:"power2.in",transformOrigin:"50% 50%"},f/30);};
words("#dv-h1",6);tl.fromTo("#dv-dev-ic",{scale:1,transformOrigin:"50% 0"},{scale:1.14,duration:.5,ease:"back.out(2)"},24/30);out("#dv-h1",70);
words("#dv-h2",74);cut("wifi",84,-50);out("#dv-h2",104);
words("#dv-h3",108);cut("ai",120,60);""")

# 8. Where to get it. 100 frames.
SHOPS = [("chrome", "Chrome"), ("edge", "Edge"), ("firefox", "Firefox"), ("vscode", "VS Code")]
scene("browsers", "#root{background:#fff}" + LINE + """
.sh{position:absolute;top:776px;width:240px;text-align:center;transform-origin:120px 0}
.sh i{display:block;width:7px;height:100px;margin:0 auto;background:#101512}
.sh img{display:block;width:190px;height:190px;margin:0 auto}
.sh b{display:block;margin-top:26px;font-size:46px;font-weight:600}
#br-free{position:absolute;left:60px;bottom:1190px;font:400 220px/1.1 "Tiro Bangla";color:#0a6b41;white-space:nowrap}
#br-soon{position:absolute;left:60px;top:1270px;font-size:50px;font-weight:600;color:#4a5550;display:flex;align-items:center;gap:22px}
#br-soon img{width:64px;height:64px;object-fit:contain}""",
f"""<div class="ln" style="top:760px"></div><p class="hd" id="br-h">{w("ব্রাউজারে এখনই পাবেন")}</p><p id="br-free">{w("একদম ফ্রি")}</p>"""
+ "".join(f'<div class="sh" id="br-{n}" style="left:{40 + n * 253}px"><i></i><img src="assets/icons/{i}.svg" alt=""><b>{b}</b></div>' for n, (i, b) in enumerate(SHOPS))
+ '<p id="br-soon"><img src="assets/icons/docs.svg" alt=""><img src="assets/icons/android.svg" alt=""><span>Google Docs ও Android শিগগিরই</span></p>',
"""words("#br-h",4);for(let n=0;n<4;n++){tl.fromTo("#br-"+n,{opacity:0},{opacity:1,duration:.04},(8+n*5)/30);tl.fromTo("#br-"+n,{rotation:n%2?-24:24,scaleY:.6},{rotation:0,scaleY:1,duration:1.1,ease:"elastic.out(1,.42)"},(8+n*5)/30);}
tl.to("#br-h",{opacity:0,filter:"blur(8px)",duration:.12},56/30);words("#br-free",62);
tl.fromTo("#br-soon",{opacity:0},{opacity:1,duration:.25},40/30);""")

# 9. The line, then one more customer. 183 frames.
scene("end", UI + """
#root{background:#0a6b41;color:#fff}
#en-logo{position:absolute;left:60px;top:190px;width:200px;height:200px;border-radius:46px;background:#fff;padding:22px}
#en-name{position:absolute;left:60px;top:420px;font:400 138px/1.1 "Tiro Bangla";letter-spacing:-.02em;white-space:nowrap}
.en-l{position:absolute;left:60px;font-size:150px;font-weight:750;line-height:1.1;white-space:nowrap;color:#7ef0b4}
#en-url{position:absolute;left:62px;top:968px;font-size:60px;font-weight:600}
#en-sheet{position:absolute;left:40px;top:1080px;width:1000px;background:#fff;border-radius:48px;height:570px;color:#0b0f0d;box-shadow:0 -20px 90px rgb(0 0 0/.35)}
#en-sheet .c{position:absolute;left:40px}""",
f"""<img id="en-logo" src="assets/icons/logo.png" alt=""><p id="en-name">{w("বাংলা স্পেল চেকার")}</p>
<p class="en-l" id="en-1" style="top:620px">{w("ঝগড়া করুন,")}</p><p class="en-l" id="en-2" style="top:785px">{w("শুদ্ধ বানানে।")}</p><p id="en-url">bnspell.habibium.com</p>
<div id="en-sheet">{comment("en-c1", "aunty", "কুলসুম আপা", "প্রাইস প্লিজ।", 'style="top:34px"')}{comment("en-c2", "us", "বাংলা স্পেল চেকার", "ফ্রি, আপু।", 'style="top:290px;left:120px"', 92)}</div>""",
"""tl.fromTo("#en-logo",{scale:.3,rotation:-20,opacity:0},{scale:1,rotation:0,opacity:1,duration:.45,ease:"back.out(1.7)"},0);words("#en-name",7);
words("#en-1",52);words("#en-2",82);tl.fromTo("#en-url",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:.4,ease:"power3.inOut"},24/30);
tl.fromTo("#en-sheet",{y:950},{y:0,duration:.4,ease:"power4.out"},117/30);pop("#en-c1",122);pop("#en-c2",146);""")

SCENES = [("group", 482), ("roll", 173), ("korola", 95), ("burst", 112), ("chart", 160), ("speed", 74), ("device", 166), ("browsers", 100), ("end", 183)]
hosts, at = "", 0
for name, length in SCENES:
    hosts += f'    <div id="{name}" data-composition-id="{name}" data-composition-src="compositions/{name}.html" data-start="{F(at)}" data-duration="{F(length)}" data-track-index="1" data-track-kind="graphics" data-width="1080" data-height="1920"></div>\n'
    at += length
cues = json.loads((HERE / "assets/sfx/cues.json").read_text()) if (HERE / "assets/sfx/cues.json").exists() else {"beds": [], "effects": []}
audio = "".join(f'    <audio id="bed-{n}" class="clip" src="assets/sfx/{b["n"]}.wav" data-start="{F(b["f"])}" data-duration="{b["d"]}" data-track-index="3" data-volume="{b["v"]}"></audio>\n' for n, b in enumerate(cues["beds"]))
audio += "".join(f'    <audio id="fx-{n}" class="clip" src="assets/sfx/{c["n"]}.wav" data-start="{F(c["f"])}" data-duration="{c["d"]}" data-track-index="{4 + n % 4}" data-volume="{c["v"]}"></audio>\n' for n, c in enumerate(cues["effects"]))
(HERE / "index.html").write_text(f"""<!doctype html>
<html lang="bn">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: 1080px; height: 1920px; overflow: hidden; background: #e9ebee; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{F(at)}" data-width="1080" data-height="1920">
{hosts}{audio}    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
""")
print("frames", at, "seconds", round(at / 30, 1))
