import json,urllib.request,sys,os,concurrent.futures as c
UA={"User-Agent":"Mozilla/5.0"}
def j(u): return json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA)))
def dl(u,p):
    if os.path.exists(p): return
    open(p,"wb").write(urllib.request.urlopen(urllib.request.Request(u,headers=UA)).read())
def tex(n):
    f=j(f"https://api.polyhaven.com/files/{n}"); got=[]
    for k,a in (("Diffuse","d"),("nor_gl","n"),("Rough","r"),("Displacement","h"),("Metal","m")):
        if k in f and "2k" in f[k]:
            o=f[k]["2k"].get("jpg") or f[k]["2k"].get("png"); e=o["url"].rsplit(".",1)[1]; dl(o["url"],f"tex/{n}_{a}.{e}"); got.append(a)
    return n,got
def hdr(n):
    f=j(f"https://api.polyhaven.com/files/{n}"); dl(f["hdri"]["1k"]["hdr"]["url"],f"tex/{n}.hdr"); return n
T="clay_plaster slate_floor_02 rough_linen red_brick_03 wood_table_large rough_pine_door white_plaster_02 crepe_satin".split()
H=["monochrome_studio_01"]
os.makedirs("tex",exist_ok=True)
with c.ThreadPoolExecutor(8) as x:
    for r in list(x.map(tex,T))+list(x.map(hdr,H)): print(r)
