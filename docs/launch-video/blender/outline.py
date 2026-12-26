# Shape with HarfBuzz and write each glyph as an SVG path, in font units, y up.
import uharfbuzz as hb,json,sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
import tempfile
# HarfBuzz reads no woff2, so unpack the site's font first.
_f=TTFont("../assets/fonts/Kalpurush.woff2"); _f.flavor=None; TTF=tempfile.gettempdir()+"/kalpurush.ttf"; _f.save(TTF)
def shape(ttf,text):
    blob=hb.Blob.from_file_path(ttf); f=hb.Font(hb.Face(blob)); b=hb.Buffer(); b.add_str(text); b.guess_segment_properties(); hb.shape(f,b)
    t=TTFont(ttf); gs=t.getGlyphSet(); o=t.getGlyphOrder(); x=0; out=[]
    for i,p in zip(b.glyph_infos,b.glyph_positions):
        g=o[i.codepoint]; pen=SVGPathPen(gs); m=(1,0,0,1,x+p.x_offset,p.y_offset); gs[g].draw(TransformPen(pen,m)); bp=BoundsPen(gs); gs[g].draw(TransformPen(bp,m))
        out.append(dict(g=g,d=pen.getCommands(),b=bp.bounds,c=i.cluster)); x+=p.x_advance
    return dict(adv=x,upm=t["head"].unitsPerEm,glyphs=out)
r={w:shape(TTF,w) for w in ("ভূল","ভুল")}
json.dump(r,open("words.json","w"))
for w,v in r.items(): print(w,v["adv"],v["upm"],[(g["g"],g["b"]) for g in v["glyphs"]])
import pathops
from fontTools.ttLib import TTFont as TF
t=TF(TTF); gs=t.getGlyphSet()
for w,v in r.items():
    p=pathops.Path()
    x=0; blob=hb.Blob.from_file_path(TTF); f=hb.Font(hb.Face(blob)); b=hb.Buffer(); b.add_str(w); b.guess_segment_properties(); hb.shape(f,b); o=t.getGlyphOrder()
    for i,q in zip(b.glyph_infos,b.glyph_positions):
        gs[o[i.codepoint]].draw(TransformPen(p.getPen(glyphSet=gs),(1,0,0,1,x+q.x_offset,q.y_offset))); x+=q.x_advance
    p.simplify(fix_winding=True,keep_starting_points=False); pen=SVGPathPen(None); p.draw(pen); v["union"]=pen.getCommands()
json.dump(r,open("words.json","w"))
