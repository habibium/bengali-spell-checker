import bpy,json,math,os,re
from mathutils import Vector
D=os.path.dirname(os.path.abspath(__file__)); W=json.load(open(D+"/words.json"))
# World units: camera sees 16 x 9. The matra sits at y = MY in every shot.
SC=.0071; MY=2.2; TOP=644
def T(n,a):
    for e in("jpg","png","exr"):
        p=f"{D}/tex/{n}_{a}.{e}"
        if os.path.exists(p): return p
def reset(samples=48,res=(1920,1080),pct=100):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
    s.render.engine="CYCLES"; s.cycles.device="CPU"; s.cycles.samples=samples; s.cycles.use_denoising=True; s.cycles.denoiser="OPENIMAGEDENOISE"
    s.cycles.use_adaptive_sampling=True; s.cycles.adaptive_threshold=.05; s.cycles.max_bounces=6
    s.render.resolution_x,s.render.resolution_y=res; s.render.resolution_percentage=pct; s.render.fps=30
    s.view_settings.view_transform="AgX"; s.view_settings.look="AgX - Medium High Contrast"; s.render.use_persistent_data=True
    s.render.threads_mode="FIXED"; s.render.threads=int(os.environ.get("TH","10"))
    s.world=bpy.data.worlds.new("w"); s.world.use_nodes=True
    return s
def world(col=(0.05,0.05,0.05),st=1,hdr=None,rot=0):
    n=bpy.context.scene.world.node_tree; bg=n.nodes["Background"] if "Background" in n.nodes else n.nodes.new("ShaderNodeBackground")
    out=next((x for x in n.nodes if x.type=="OUTPUT_WORLD"),None) or n.nodes.new("ShaderNodeOutputWorld"); n.links.new(bg.outputs[0],out.inputs[0])
    bg.inputs[1].default_value=st
    if hdr:
        e=n.nodes.new("ShaderNodeTexEnvironment"); e.image=bpy.data.images.load(f"{D}/tex/{hdr}.hdr"); m=n.nodes.new("ShaderNodeMapping"); c=n.nodes.new("ShaderNodeTexCoord")
        m.inputs["Rotation"].default_value=(math.radians(90),0,rot); n.links.new(c.outputs["Generated"],m.inputs[0]); n.links.new(m.outputs[0],e.inputs[0]); n.links.new(e.outputs[0],bg.inputs[0])
    else: bg.inputs[0].default_value=(*col,1)
def camera(z=22,fov_w=16,tilt=0,x=0,y=0,fstop=None,focus=0):
    c=bpy.data.cameras.new("c"); o=bpy.data.objects.new("c",c); bpy.context.collection.objects.link(o); c.sensor_width=36; c.lens=36*z/fov_w
    r=math.radians(tilt); o.location=(x,y-z*math.sin(r),z*math.cos(r)); o.rotation_euler=(r,0,0); bpy.context.scene.camera=o
    if fstop: c.dof.use_dof=True; c.dof.focus_distance=z-focus; c.dof.aperture_fstop=fstop
    return o
def area(loc,size,power,col=(1,1,1),target=(0,0,0),sizey=None):
    l=bpy.data.lights.new("a","AREA"); l.energy=power; l.size=size; l.color=col
    if sizey: l.shape="RECTANGLE"; l.size_y=sizey
    o=bpy.data.objects.new("a",l); bpy.context.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat("-Z","Y").to_euler(); return o
def pbr(name,tex=None,scale=.2,color=None,rough=None,metal=0,tint=None,disp=0,normal=1,mix=1,rot=0,coat=0,off=(0,0)):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; b=next(x for x in n.nodes if x.type=="BSDF_PRINCIPLED"); out=next(x for x in n.nodes if x.type=="OUTPUT_MATERIAL")
    b.inputs["Metallic"].default_value=metal; b.inputs["Coat Weight"].default_value=coat
    if color: b.inputs["Base Color"].default_value=(*color,1)
    if rough is not None: b.inputs["Roughness"].default_value=rough
    if tex:
        c=n.nodes.new("ShaderNodeTexCoord"); mp=n.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value=(scale,)*3; mp.inputs["Rotation"].default_value=(0,0,rot); mp.inputs["Location"].default_value=(*off,0); n.links.new(c.outputs["Object"],mp.inputs[0])
        def im(a,cs):
            p=T(tex,a)
            if not p: return None
            i=n.nodes.new("ShaderNodeTexImage"); i.image=bpy.data.images.load(p,check_existing=True); i.image.colorspace_settings.name=cs; i.projection="BOX"; i.projection_blend=.2; n.links.new(mp.outputs[0],i.inputs[0]); return i
        d=im("d","sRGB")
        if d and mix>0:
            s=d.outputs[0]
            if tint:
                x=n.nodes.new("ShaderNodeMix"); x.data_type="RGBA"; x.blend_type="MULTIPLY"; x.inputs[0].default_value=1; n.links.new(s,x.inputs[6]); x.inputs[7].default_value=(*tint,1); s=x.outputs[2]
            if color and mix<1:
                x=n.nodes.new("ShaderNodeMix"); x.data_type="RGBA"; x.inputs[0].default_value=mix; x.inputs[6].default_value=(*color,1); n.links.new(s,x.inputs[7]); s=x.outputs[2]
            n.links.new(s,b.inputs["Base Color"])
        r=im("r","Non-Color")
        if r and rough is None: n.links.new(r.outputs[0],b.inputs["Roughness"])
        nm=im("n","Non-Color")
        if nm and normal:
            k=n.nodes.new("ShaderNodeNormalMap"); k.inputs[0].default_value=normal; n.links.new(nm.outputs[0],k.inputs[1]); n.links.new(k.outputs[0],b.inputs["Normal"])
    m["bsdf"]=b.name
    return m
def nodes(m): n=m.node_tree; return n,n.nodes[m["bsdf"]]
def plane(mat,w=40,h=26,z=0,sub=0):
    bpy.ops.mesh.primitive_plane_add(size=1,location=(0,0,z)); o=bpy.context.object; o.scale=(w,h,1); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(mat)
    if sub:
        a=o.modifiers.new("s","SUBSURF"); a.subdivision_type="SIMPLE"; a.levels=a.render_levels=sub
    return o
def pt(x,y): # font units to world, matra top on MY, word centred
    return ((x-(1223-60)/2)*SC,(y-TOP)*SC+MY)
def curve(word="ভূল",extrude=.2,bevel=.03,mat=None,z=0,fill="BOTH",only=None,offset=0,res=4):
    c=bpy.data.curves.new("w","CURVE"); c.dimensions="2D"; c.fill_mode=fill; c.resolution_u=12
    for g in ([{"d":W[word]["union"]}] if only is None else [W[word]["glyphs"][k] for k in only]):
        toks=re.findall(r"[MLHVQCZ]|-?\d+\.?\d*",g["d"]); i=0; cur=None; pts=[]; cmd=None
        def num():
            nonlocal i; v=float(toks[i]); i+=1; return v
        def flush():
            nonlocal pts
            if len(pts)>2:
                if (Vector(pts[0][1])-Vector(pts[-1][1])).length<1e-5: pts[0]=(pts[-1][0],pts[0][1],pts[0][2]); pts.pop()
                s=c.splines.new("BEZIER"); s.bezier_points.add(len(pts)-1); s.use_cyclic_u=True
                for p,(l,co,r) in zip(s.bezier_points,pts): p.handle_left_type=p.handle_right_type="FREE"; p.co=(*co,0); p.handle_left=(*(l or co),0); p.handle_right=(*(r or co),0)
            pts=[]
        while i<len(toks):
            if toks[i].isalpha(): cmd=toks[i]; i+=1
            if cmd=="M": flush(); cur=(num(),num()); pts=[(None,pt(*cur),None)]; cmd="L"
            elif cmd=="L": cur=(num(),num()); pts.append((None,pt(*cur),None))
            elif cmd=="H": cur=(num(),cur[1]); pts.append((None,pt(*cur),None))
            elif cmd=="V": cur=(cur[0],num()); pts.append((None,pt(*cur),None))
            elif cmd=="Q":
                q=(num(),num()); e=(num(),num()); a=[cur[k]+2/3*(q[k]-cur[k]) for k in(0,1)]; b=[e[k]+2/3*(q[k]-e[k]) for k in(0,1)]
                l,co,_=pts[-1]; pts[-1]=(l,co,pt(*a)); pts.append((pt(*b),pt(*e),None)); cur=e
            elif cmd=="C":
                a=(num(),num()); b=(num(),num()); e=(num(),num()); l,co,_=pts[-1]; pts[-1]=(l,co,pt(*a)); pts.append((pt(*b),pt(*e),None)); cur=e
            elif cmd=="Z": flush()
        flush()
    c.extrude=extrude; c.bevel_depth=bevel; c.bevel_resolution=res; c.offset=offset
    o=bpy.data.objects.new("word",c); bpy.context.collection.objects.link(o); o.location.z=z
    if mat: c.materials.append(mat)
    return o
def to_mesh(o,remesh=None):
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.convert(target="MESH"); o=bpy.context.object
    if remesh: r=o.modifiers.new("r","REMESH"); r.mode="VOXEL"; r.voxel_size=remesh; r.use_smooth_shade=True; bpy.ops.object.modifier_apply(modifier="r")
    return o
def still(path): bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)

import numpy as np
from shapely.geometry import Polygon
from shapely.ops import unary_union
def poly(word="ভূল"):
    """The word as one shapely shape in world units."""
    o=curve(word,0,0,None); c=o.data; rings=[]
    for s in c.splines:
        pts=[]; n=len(s.bezier_points)
        for i in range(n):
            a,b=s.bezier_points[i],s.bezier_points[(i+1)%n]
            for k in range(14):
                t=k/14; p=(1-t)**3*a.co+3*(1-t)**2*t*a.handle_right+3*(1-t)*t*t*b.handle_left+t**3*b.co; pts.append((p.x,p.y))
        rings.append(Polygon(pts).buffer(0))
    bpy.data.objects.remove(o); rings.sort(key=lambda p:-p.area); g=rings[0]
    for p in rings[1:]:
        g=g.difference(p) if g.contains(p.representative_point()) else g.union(p)
    return g
def geoms(g): return [x for x in getattr(g,"geoms",[g]) if x.geom_type=="Polygon" and not x.is_empty]
def from_poly(g,extrude=.05,bevel=.01,mat=None,z=0):
    c=bpy.data.curves.new("p","CURVE"); c.dimensions="2D"; c.fill_mode="BOTH"; c.extrude=extrude; c.bevel_depth=bevel; c.bevel_resolution=2
    for p in geoms(g):
        for r in [p.exterior,*p.interiors]:
            q=list(r.coords)[:-1]; s=c.splines.new("POLY"); s.points.add(len(q)-1); s.use_cyclic_u=True
            for a,b in zip(s.points,q): a.co=(*b,0,1)
    o=bpy.data.objects.new("p",c); bpy.context.collection.objects.link(o); o.location.z=z
    if mat: c.materials.append(mat)
    return o
def tubes(lines,radius,mat,z=0,cyclic=False):
    c=bpy.data.curves.new("t","CURVE"); c.dimensions="3D"; c.bevel_depth=radius; c.bevel_resolution=3; c.use_fill_caps=True
    for q in lines:
        s=c.splines.new("POLY"); s.points.add(len(q)-1); s.use_cyclic_u=cyclic
        for a,b in zip(s.points,q): a.co=(b[0],b[1],b[2] if len(b)>2 else 0,1)
    o=bpy.data.objects.new("t",c); bpy.context.collection.objects.link(o); o.location.z=z; c.materials.append(mat); return o
def orbit(cam,yaw,pitch=0,z=22,pivot=(0,0,0)):
    from mathutils import Euler
    r=Euler((math.radians(-pitch),math.radians(yaw),0),"YXZ") if False else (Euler((0,math.radians(yaw),0)).to_matrix()@Euler((math.radians(-pitch),0,0)).to_matrix())
    cam.location=Vector(pivot)+r@Vector((0,0,z)); cam.rotation_euler=r.to_euler()
