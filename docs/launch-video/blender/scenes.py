import sys,time,random; sys.path.insert(0,D if (D:=__import__("os").path.dirname(__import__("os").path.abspath(__file__))) else "."); from lib import *
# Each scene builds itself and returns light(u): the light's move for u in 0..1.
def terracotta(word="ভূল"):
    world((.10,.12,.16),.8); m=pbr("clay","clay_plaster",.11,tint=(1,.40,.20),normal=1.3); plane(m); curve(word,.42,.10,m,.1)
    k=area((-10,7,6),1.6,5200,(1,.84,.68)); area((9,-3,9),8,700,(.6,.75,1))
    return lambda u:setattr(k,"location",(-10+5*u,7,6))
def wood():
    world(hdr="monochrome_studio_01",st=.8); m=pbr("bed","rough_pine_door",.10,tint=(.35,.28,.22),rot=1.57); plane(m,z=-.6)
    t=pbr("type",None,color=(.50,.51,.53),rough=.30,metal=1); n,p=nodes(t); q=n.nodes.new("ShaderNodeTexCoord"); a=n.nodes.new("ShaderNodeTexNoise"); a.inputs["Scale"].default_value=3; a.inputs["Detail"].default_value=14; a.inputs["Roughness"].default_value=.72; n.links.new(q.outputs["Object"],a.inputs[0]); bu=n.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value=.22; bu.inputs["Distance"].default_value=.12; n.links.new(a.outputs[0],bu.inputs["Height"]); n.links.new(bu.outputs[0],p.inputs["Normal"]); r=n.nodes.new("ShaderNodeMapRange"); r.inputs[1].default_value=.35; r.inputs[2].default_value=.65; r.inputs[3].default_value=.22; r.inputs[4].default_value=.5; n.links.new(a.outputs[0],r.inputs[0]); n.links.new(r.outputs[0],p.inputs["Roughness"]); curve("ভূল",.5,.04,t,0)
    # printing furniture: strips of wood that lock the type in place
    s=pbr("strip","wood_table_large",.2,tint=(.62,.45,.32),off=(2,3))
    for x0,x1,y0,y1 in((-14,14,2.6,3.3),(-14,14,3.4,5.4),(-14,-4.95,-6,2.5),(5.0,14,-6,2.5)): from_poly(Polygon([(x0,y0),(x1,y0),(x1,y1),(x0,y1)]),.3,.04,s,-.2)
    k=area((-9,6,8),3,1700,(1,.9,.78)); return lambda u:setattr(k,"location",(-9+6*u,6,8))
def chalk():
    world((.5,.55,.5),.35); b=pbr("board","slate_floor_02",.07,color=(.020,.062,.045),mix=.12,rough=.75,normal=.5); plane(b)
    n,p=nodes(b); 
    m=pbr("chalk",None,color=(.93,.92,.86),rough=1); n,p=nodes(m); c=n.nodes.new("ShaderNodeTexCoord"); mp=n.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value=(0,0,.5); mp.inputs["Scale"].default_value=(1.1,9,1); n.links.new(c.outputs["Object"],mp.inputs[0])
    a=n.nodes.new("ShaderNodeTexNoise"); a.inputs["Scale"].default_value=1.4; a.inputs["Detail"].default_value=12; a.inputs["Roughness"].default_value=.78; n.links.new(mp.outputs[0],a.inputs[0])
    f=n.nodes.new("ShaderNodeTexNoise"); f.inputs["Scale"].default_value=26; f.inputs["Detail"].default_value=6; n.links.new(c.outputs["Object"],f.inputs[0])
    q=n.nodes.new("ShaderNodeMath"); q.operation="MULTIPLY"; n.links.new(a.outputs[0],q.inputs[0]); n.links.new(f.outputs[0],q.inputs[1])
    r=n.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position=.17; r.color_ramp.elements[1].position=.24; n.links.new(q.outputs[0],r.inputs[0]); n.links.new(r.outputs[0],p.inputs["Alpha"])
    g=poly(); random.seed(3)
    from_poly(g.buffer(-.02),0,0,m,.012)
    # stick chalk leaves a harder edge than its fill
    e=pbr("edge",None,color=(1,.99,.94),rough=1); ln=[]
    for p_ in geoms(g.buffer(-.045)):
        for ring in[p_.exterior,*p_.interiors]:
            L=ring.length; s=0
            while s<L:
                w=random.uniform(.05,.5); ln.append([(*ring.interpolate(min(L,s+w*j/6)).coords[0],0) for j in range(7)]); s+=w+random.choice((.01,.02,.05))
    tubes(ln,.022,e,.012)
    k=area((-7,6,9),4,1500,(1,.97,.9)); return lambda u:setattr(k,"location",(-7+8*u,6,9))
def kantha():
    world((.8,.8,.85),.35); f=pbr("cloth","rough_linen",.22,tint=(.62,.03,.045),normal=1.2); o=plane(f,sub=8)
    tx=bpy.data.textures.new("w","CLOUDS"); tx.noise_scale=1.1; d=o.modifiers.new("d","DISPLACE"); d.texture=tx; d.strength=.10; d.mid_level=.5
    th=pbr("thread",None,color=(.93,.90,.80),rough=.75); gr=pbr("thread2",None,color=(.95,.60,.06),rough=.7); random.seed(1); g=poly(); a=[];b=[]
    def run(gg,out,L=.19,gap=.075,j=.015):
        for p in geoms(gg):
            for r in[p.exterior,*p.interiors]:
                s=random.uniform(0,.2)
                while s+L<r.length:
                    q=[]; 
                    for i in range(6):
                        t=i/5; x,y=r.interpolate(s+L*t).coords[0]; q.append((x+random.uniform(-j,j)*.5,y+random.uniform(-j,j)*.5,.03+.035*math.sin(math.pi*t)))
                    out.append(q); s+=L+gap
    k=0
    while not (h:=g.buffer(-.045-.095*k)).is_empty and k<9: run(h,a); k+=1
    for i in range(1,4): run(g.buffer(.13+.17*(i-1)),b if i==1 else a,.14,.10)
    for i in range(4,44): run(g.buffer(.13+.17*(i-1)),a,.09,.17)
    tubes(a,.034,th,.04); tubes(b,.036,gr,.04)
    k=area((-9,6,5),2.4,1500,(1,.93,.84)); return lambda u:setattr(k,"location",(-9+5*u,6,5))
def rickshaw():
    world((.7,.75,.85),.5); g=poly()
    en=lambda n,c,r=.18:pbr(n,None,color=c,rough=r,coat=.6)
    plane(en("blue",(.012,.10,.42)))
    sh=lambda dx,dy:unary_union([__import__("shapely.affinity",fromlist=["x"]).translate(g,dx*i/16,dy*i/16) for i in range(17)])
    from_poly(sh(.42,-.42).buffer(.13),.004,.004,en("w",(.92,.9,.84)),.01); from_poly(sh(.42,-.42).buffer(.06),.004,.004,en("pink",(.80,.02,.16)),.025); from_poly(g.buffer(.06),.004,.004,en("w2",(.92,.9,.84)),.04); from_poly(g,.004,.004,en("y",(.95,.52,.01)),.055)
    # brush highlights on the upper left of each stroke
    aff=__import__("shapely.affinity",fromlist=["x"]); hi=g.buffer(-.07).difference(aff.translate(g.buffer(-.07),.09,-.09)); from_poly(hi.buffer(-.008),.003,.002,en("hi",(1,.88,.42)),.07)
    lo=g.buffer(-.05).difference(aff.translate(g.buffer(-.05),-.12,.12)); from_poly(lo.buffer(-.008),.003,.002,en("lo",(.85,.16,.01)),.068)
    # painted dots, as on rickshaw back plates
    dm=[en("d1",(.92,.9,.84)),en("d2",(.80,.02,.16)),en("d3",(.0,.40,.16)),en("d4",(.95,.52,.01))]
    from shapely.geometry import Point
    for y in(3.55,):
        for i in range(-13,14):
            P=Point(i*.78,y)
            pet=unary_union([aff.rotate(aff.scale(Point(i*.78+.17,y).buffer(.13),1.25,.8),a,origin=(i*.78,y)) for a in range(0,360,60)]); from_poly(pet,.004,.004,dm[0 if i%2 else 1],.02); from_poly(P.buffer(.09),.004,.004,dm[3],.035)
    k=area((-13,9,8),4,2600); s2=area((-16,3,7),1.2,900,sizey=9); return lambda u:(setattr(k,"location",(-13+3*u,9,8)),setattr(s2,"location",(-17+10*u,3,7)))
def wall():
    world((.75,.82,.95),.55); plane(pbr("plaster","white_plaster_02",.10,normal=1.4)); g=poly(); aff=__import__("shapely.affinity",fromlist=["x"])
    def paint(n,c):
        m=pbr(n,"white_plaster_02",.10,color=c,mix=0,rough=.6,normal=1.4); q,p=nodes(m); co=q.nodes.new("ShaderNodeTexCoord"); a=q.nodes.new("ShaderNodeTexNoise"); a.inputs["Scale"].default_value=5; a.inputs["Detail"].default_value=14; a.inputs["Roughness"].default_value=.75; q.links.new(co.outputs["Object"],a.inputs[0]); r=q.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position=.34; r.color_ramp.elements[1].position=.42; q.links.new(a.outputs[0],r.inputs[0]); q.links.new(r.outputs[0],p.inputs["Alpha"]); return m
    from_poly(aff.translate(g,.14,-.14),0,0,paint("blk",(.012,.012,.014)),.004); from_poly(g,0,0,paint("red",(.62,.012,.012)),.008)
    k=area((-12,9,7),.6,4200,(1,.88,.70)); return lambda u:setattr(k,"location",(-12+3*u,9,7))
def marigold():
    world((.65,.75,.9),.5); plane(pbr("leaf","crepe_satin",.12,tint=(.03,.30,.10),normal=1)); random.seed(5); fl=[]
    for v,col in enumerate(((.95,.27,.004),(.98,.46,.006),(.80,.13,.003))):
        me=bpy.data.meshes.new("f"); V=[];F=[]
        for ring in range(9):
            t=ring/8; cnt=int(20-12*t); R=.27*(1-t*.9); zc=.05+.20*t; tilt=.25+1.1*t
            for i in range(cnt):
                a=2*math.pi*(i+.5*(ring%2))/cnt+random.uniform(-.12,.12); w=.062; L=.10
                for k,(du,dv,dz) in enumerate(((-w*.6,0,0),(w*.6,0,0),(w*1.05,L*.7,.012),(w*.35,L*1.05,-.012),(0,L*.92,.018),(-w*.4,L*1.05,-.012),(-w*1.05,L*.7,.012))):
                    rr=R+dv*math.cos(tilt)-.05; z=zc+dv*math.sin(tilt)+dz; V.append((math.cos(a)*rr-math.sin(a)*du,math.sin(a)*rr+math.cos(a)*du,z))
                b=len(V)-7; F.append(tuple(range(b,b+7)))
        me.from_pydata(V,[],F); m=pbr(f"p{v}",None,color=col,rough=.55); nodes(m)[1].inputs["Subsurface Weight"].default_value=.25; nodes(m)[1].inputs["Subsurface Radius"].default_value=(.1,.04,.01); me.materials.append(m); fl.append(me)
    from shapely.geometry import Point
    g=poly(); pts=[]; tries=0; inner=g.buffer(-.10); x0,y0,x1,y1=g.bounds
    # poisson fill, edges first so the letters stay crisp
    for p in geoms(g.buffer(-.17)):
        for r in[p.exterior,*p.interiors]:
            s=0
            while s<r.length:
                q=r.interpolate(s).coords[0]
                if all((q[0]-a)**2+(q[1]-b)**2>.30**2 for a,b in pts): pts.append(q)
                s+=.05
    while tries<30000:
        tries+=1; q=(random.uniform(x0,x1),random.uniform(y0,y1))
        if inner.contains(Point(q)) and all((q[0]-a)**2+(q[1]-b)**2>.31**2 for a,b in pts): pts.append(q)
    thin=g.buffer(-.045)
    for p in geoms(thin):
        s=0; r=p.exterior
        while s<r.length:
            q=r.interpolate(s).coords[0]
            if all((q[0]-a)**2+(q[1]-b)**2>.27**2 for a,b in pts): pts.append(q)
            s+=.05
    for q in pts:
        o=bpy.data.objects.new("f",random.choice(fl)); bpy.context.collection.objects.link(o); s=random.uniform(.72,.86); o.scale=(s,s,s*1.1); o.location=(*q,random.uniform(0,.05)); o.rotation_euler=(random.uniform(-.3,.3),random.uniform(-.3,.3),random.uniform(0,6.3))
    k=area((-8,8,8),2,2300,(1,.93,.82)); return lambda u:setattr(k,"location",(-8+6*u,8,8))
def neon():
    world((.01,.012,.03),1); plane(pbr("brick","red_brick_03",.12,tint=(.5,.5,.6),normal=1.3,rot=1.5708),z=-.55); g=poly()
    def em(n,c,s): m=pbr(n,None,color=(0,0,0)); p=nodes(m)[1]; p.inputs["Emission Color"].default_value=(*c,1); n=m.node_tree; lp=n.nodes.new("ShaderNodeLightPath"); r=n.nodes.new("ShaderNodeMapRange"); r.inputs[3].default_value=s*9; r.inputs[4].default_value=s; n.links.new(lp.outputs["Is Camera Ray"],r.inputs[0]); n.links.new(r.outputs[0],p.inputs["Emission Strength"]); return m
    A=em("cy",(.01,.36,1),2.6); B=em("mg",(1,.015,.20),2.8); outer=[];inner=[]
    for p in geoms(g.buffer(.02).buffer(-.02)):
        for r in[p.exterior,*p.interiors]: outer.append([(*r.interpolate(i/300,normalized=True).coords[0],0) for i in range(300)])
    for p in geoms(g.buffer(-.19)):
        r=p.exterior
        if r.length>.8: inner.append([(*r.interpolate(i/200,normalized=True).coords[0],0) for i in range(200)])
    tubes(outer,.055,A,0,True); tubes(inner,.04,B,0,True)
    dk=pbr("clip",None,color=(.03,.03,.03),rough=.4,metal=1)
    for r in outer:
        for i in range(0,300,37): x,y,_=r[i]; tubes([[(x,y,-.5),(x,y,-.03)]],.028,dk)
    k=area((0,9,10),6,420,(.25,.32,1)); return lambda u:setattr(k.data,"energy",420)
S=dict(terracotta=terracotta,wood=wood,chalk=chalk,kantha=kantha,rickshaw=rickshaw,wall=wall,marigold=marigold,neon=neon)

# name, frames, step, yaw from, yaw to
SHOTS=[("terracotta",96,3,-7,-3.6),("wood",16,1,-3.6,-2.8),("chalk",16,1,-2.8,-2),("kantha",15,1,-2,-1.1),("rickshaw",15,1,-1.1,-.3),("wall",13,1,-.3,.5),("marigold",13,1,.5,1.3),("neon",16,1,1.3,2.2),("end",120,3,-5,-1)]
# Frames each montage shot is on screen; the rest are never seen.
NEED=dict(wood=15,chalk=15,kantha=15,rickshaw=15,wall=10,marigold=10,neon=10)
if __name__=="__main__":
    n=sys.argv[1]; t=time.time()
    if n=="film":
        for name,fr,step,y0,y1 in SHOTS:
            if len(sys.argv)>2 and name not in sys.argv[2].split(","): continue
            os.makedirs(f"{D}/film/{name}",exist_ok=True); reset(40 if name in("terracotta","end") else 24); c=camera(); l=terracotta("ভুল") if name=="end" else S[name]()
            fs=list(range(0,fr,step));
            if fs[-1]!=fr-1: fs.append(fr-1+(step-(fr-1)%step)%step)
            fs=fs[:NEED.get(name,len(fs))]
            for k,f in enumerate(fs):
                p=f"{D}/film/{name}/{k:04d}.jpg"
                if os.path.exists(p): continue
                u=f/(fr-1); orbit(c,y0+(y1-y0)*u,1.5); l(u); s=bpy.context.scene; s.render.image_settings.file_format="JPEG"; s.render.image_settings.quality=97; t1=time.time(); still(p); print("DONE",name,k,round(time.time()-t1,1),flush=True)
    else:
        reset(40,pct=50); c=camera(); l=S[n](); orbit(c,-1,1.5); l(.5); still(f"{D}/out/s_{n}.png"); print("DONE",n,round(time.time()-t,1))
