"""Build the twelve match badges in Blender. The game loads one 4 by 3 WebP atlas.
Run with blender --background --factory-startup --python models/build_badges.py
"""
from pathlib import Path
from math import sin, cos, pi, radians
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parent.parent
out = root / '.sites-runtime' / 'aster'
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.render.film_transparent = True
s.render.threads_mode = 'FIXED'
s.render.threads = 6
s.cycles.samples = 42
s.cycles.use_denoising = True
s.cycles.max_bounces = 5
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.refresh_devices()
    cards = [d for d in prefs.devices if d.type == 'OPTIX']
    if cards:
        card = next((d for d in cards if '4070' in d.name), cards[0])
        for d in prefs.devices:
            d.use = d == card
        s.cycles.device = 'GPU'
except Exception:
    pass
s.view_settings.view_transform = 'AgX'
s.view_settings.look = 'AgX - Medium High Contrast'
s.view_settings.exposure = .17
s.render.resolution_percentage = 100
s.render.resolution_x, s.render.resolution_y = 1536,1152
s.render.image_settings.file_format = 'WEBP'
s.render.image_settings.color_mode = 'RGBA'
s.render.image_settings.quality = 96
s.world = bpy.data.worlds.new('Paper sweep')
s.world.color = (.47,.55,.71)
s.render.filepath = str(root / 'public' / 'assets' / 'badges.webp')
camera = bpy.data.cameras.new('Contact sheet')
cam = bpy.data.objects.new('Contact sheet',camera)
s.collection.objects.link(cam)
cam.location = (0,-24,0)
cam.rotation_euler.x = pi/2
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 12.8
s.camera = cam

def softbox(x,y,z,watts,width,height,rgb):
    lamp=bpy.data.lights.new("Silk", type="AREA")
    lamp.energy=watts
    lamp.color=rgb
    lamp.shape='RECTANGLE'
    lamp.size=width
    lamp.size_y=height
    ob=bpy.data.objects.new("Silk",lamp)
    s.collection.objects.link(ob)
    ob.location=(x,y,z)
    ob.rotation_euler=(-ob.location).to_track_quat('-Z','Y').to_euler()

softbox(-7,-8,11,2600,12,5,(1,.95,.87))
softbox(7,-6,5,1625,3,13,(.66,.88,1))
softbox(0,6,8,3250,16,5,(1,.86,.68))
softbox(-9,-3,-4,1050,2,11,(.57,.79,1))
softbox(3,-8,-5,420,11,3,(1,.8,.64))

def linear(h):
    v=int(h,16)/255
    return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4

def mat(name,rgb,metal=.13,rough=.26,coat=.33):
    m=bpy.data.materials.new(name)
    m.diffuse_color=tuple(linear(rgb[i:i+2]) for i in (0,2,4))+(1,)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=m.diffuse_color
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Coat Weight'].default_value=coat
    bs.inputs['Coat Roughness'].default_value=.138
    return m

gold=mat('Citrus gold','FFB320',.61,.235)
yellow=mat('Amber enamel','FFCA10',.21,.23)
scarlet=mat('Cherry','FA3259',.16,.23)
pink=mat('Popping candy','FF5C98',.05,.24)
orange=mat('Orangina','FF6B1E')
navy=mat('Deep navy','11233E',.43)
black=mat('Graphite','101521',.12,.38)
white=mat('Cream','FFFBDE',.12,.21)
steel=mat('Stainless','BAD9F4',.65,.23)
mint=mat('Soda','00E7BB',.1,.2,.5)
sea=mat('Deep sea','037E91',.34,.245)
blue=mat('Hydrangea','2880FF',.35,.24)
violet=mat('Iris','8549FF',.28)
lilac=mat('Frosting','E086FF',.18,.22)
sky=mat('Blue ice','5DF6FF',.22,.18,.49)
lime=mat('Lime peel','BFFF24')
def slot(n,tilt,turn,spin,scale=1):
    global pivot
    pivot=bpy.data.objects.new('Badge %02d'%n,None)
    s.collection.objects.link(pivot)
    pivot.location=((n%4-1.5)*3.2,0,(1-n//4)*3.2)
    pivot.scale=(scale,)*3
    pivot.rotation_euler=(radians(tilt),radians(spin),radians(turn))

def finish(ob,m,b=0,smooth=True):
    ob.parent=pivot
    ob.name=m.name
    ob.data.materials.append(m)
    for polygon in ob.data.polygons:
        polygon.use_smooth=smooth
    if b:
        bevel=ob.modifiers.new("Rolled edges","BEVEL")
        bevel.segments=6
        bevel.width=b
        bevel.harden_normals=True
        mod=ob.modifiers.new("Weighted normals","WEIGHTED_NORMAL")
        mod.keep_sharp=True
    return ob

def ball(m,x,z,r,y=0,ry=None,rz=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=30,location=(x,y,z))
    ob=bpy.context.object
    ob.scale=(r,ry if ry else r,rz if rz else r)
    return finish(ob,m)

def bar(m,x,z,w,h,d,y=0,b=.065,rot=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z))
    ob=bpy.context.object
    ob.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    ob.rotation_euler[1]=radians(rot)
    return finish(ob,m,min(b,min(w,d,h)*.46))

def tube(m,a,b,r,edge=.032,n=48):
    a,b=Vector(a),Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=(a-b).length,location=(a+b)/2)
    ob=bpy.context.object
    ob.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    return finish(ob,m,min(edge,(a-b).length*.36))

def disk(m,x,z,r,d,y=0,b=.03,sides=64):
    return tube(m,(x,y-d/2,z),(x,y+d/2,z),r,b,sides)

def ring(m,x,z,r,b,y=0):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=b,major_segments=80,
                                    minor_segments=14,location=(x,y,z),rotation=(pi/2,0,0))
    return finish(bpy.context.object,m)

def polygon(m,path,d,y=0,b=.064):
    pts=[(x,t,z) for t in (y-d/2,y+d/2) for x,z in path]
    n=len(path)
    faces=[list(range(n)),list(reversed(range(n,n*2)))]
    faces.extend(((i+1)%n,i,i+n,n+(i+1)%n) for i in range(n))
    mesh=bpy.data.meshes.new("Stamp")
    mesh.from_pydata(pts,[],faces)
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    ob=bpy.data.objects.new("Stamp",mesh)
    s.collection.objects.link(ob)
    return finish(ob,m,b)

def star(m,x,z,r,y,d=.16,b=.04,k=.55):
    path=[]
    for i in range(10):
        rad=r*k if i%2 else r
        path.append((x+rad*sin(i*pi/5),z+rad*cos(i*pi/5)))
    return polygon(m,path,d,y,b)

def lens(color,trim,center):
    disk(navy,0,0,1.047,.73)
    disk(color,0,0,1.124,.4,-.087,.08)
    disk(steel,0,0,1.01,.248,-.32)
    disk(navy,0,0,.932,.205,-.42)
    ball(sea,0,0,.851,-.489,.1,.851)
    ring(trim,0,0,.902,.065,-.534)
    ring(color,0,0,.592,.04,-.592)
    for k in range(4):
        a=k*pi/2
        x,z=sin(a),cos(a)
        bar(navy,x*1.059,z*1.032,.366,.354,.42,-.15,.06,k*90)
        bar(color,x*1.083,z*1.055,.237,.3,.117,-.412,.035,k*90)
        bar(white,x*.68,z*.68,.077,.813,.089,-.614,.026,k*90)
    if center:
        star(yellow,0,0,.397,-.62,.125,.035)
    else:
        disk(scarlet,0,0,.182,.11,-.625)
        ring(white,0,0,.18,.031,-.678)
    ball(white,-.414,.414,.117,-.639,.025,.089)

# 00. Swirling soda drop and two small bubbles. Rounded radial profile.
slot(0,5,-14,11,1.064)
profile=[(.03,-1.17),(.3,-1.126),(.55,-1.01),(.74,-.81),(.86,-.53),
         (.87,-.28),(.81,-.013),(.69,.26),(.515,.53),(.312,.817),(.14,1.09),(.068,1.23),(.014,1.28)]
n=72
points=[]
for r,z in profile:
    for i in range(n):
        a=i*2*pi/n
        points.append((r*cos(a),r*sin(a),z))
faces=[]
for j in range(len(profile)-1):
    for k in range(n):
        i=j*n+k
        nxt=j*n+(k+1)%n
        faces.append((i,nxt,nxt+n,i+n))
mesh=bpy.data.meshes.new("Fizz")
mesh.from_pydata(points,[],faces)
drop=bpy.data.objects.new("Fizz",mesh)
s.collection.objects.link(drop)
finish(drop,mint)
drop.modifiers.new("Bubble","SUBSURF").levels=2
ball(white,-.444,.087,.114,-.597,.076,.277).rotation_euler[1]=.43
ball(white,-.552,-.273,.07,-.684,.093,.084)
ball(sky,.864,.638,.19)
ball(white,.717,.988,.095)
ball(mint,-.936,-.717,.173)
# 01. Crossover foam darts.
slot(1,-9,10,-7,.985)
for sign,m,t in [(1,mint,sea),(-1,scarlet,pink)]:
    def joined(z):
        return Vector((.707*z,sign*.237,sign*.707*z))
    tube(t,joined(-1.13),joined(.91),.265)
    tube(m,joined(-.9),joined(1),.285)
    for v,w,mat,r in [(-1.25,-1.13,gold,.34),(-1.1,-.96,navy,.353),
                      (-.25,-.08,white,.29),(.62,.73,gold,.31),(.79,.876,navy,.32)]:
        tube(mat,joined(v),joined(w),r)
    tube(white,joined(.89),joined(1.19),.352)
    ball(m,joined(1.221).x,joined(1.221).z,.34,joined(1.221).y)
disk(gold,0,0,.446,.11,-.531)
disk(navy,0,0,.376,.07,-.604)
star(white,0,0,.32,-.666,.116,.029)
# 02. Team scope.
slot(2,-9,-23,-9,1.04)
lens(blue,sky,False)
# 03. Three-pointed crown and a faceted jewel.
slot(3,10,-13,-10,.954)
crown=[(-1.26,.75),(-.605,.23),(0,1.103),(.605,.23),(1.26,.75),(.976,-.822),(-.976,-.822)]
polygon(gold,crown,.832,0,.083)
polygon(yellow,[(x*.918,z*.88) for x,z in crown],.161,-.421,.066)
for x,z in [(-1.26,.75),(0,1.103),(1.26,.75)]:
    ball(gold,x,z,.172,-.023)
    ball(white,x-.059,z+.061,.044,-.177)
bar(gold,0,-.78,2.233,.483,1.09,0,.147)
bar(scarlet,0,-.793,2.204,.207,1.124,0,.079)
bar(white,0,-.998,2.109,.111,1.086,0,.041)
for x in [-.76,-.482,.482,.76]:
    ball(white,x,-.782,.076,-.566)
gem=[(-.369,-.06),(0,.426),(.369,-.06),(0,-.528)]
polygon(white,gem,.178,-.564,.047)
polygon(scarlet,[(x*.744,z*.744-.016) for x,z in gem],.237,-.632,.041)
ball(pink,-.057,.031,.058,-.76,.035,.096)
# 04. A lightning bolt in the shattering ring.
slot(4,-7,-17,6,.955)
ring(gold,0,0,.989,.123)
ring(orange,0,0,.989,.072,-.115)
bolt=[(-.114,1.319),(.797,1.319),(.147,.286),(.884,.286),(-.534,-1.364),
      (-.173,-.271),(-.965,-.271)]
polygon(orange,bolt,.443,-.26,.087)
polygon(yellow,[(x*.839,z*.839) for x,z in bolt],.177,-.483,.046)
for x,z in [(-1.13,.883),(1.081,-.742)]:
    star(white,x,z,.251,-.48,.108,.026)
# 05. Three team-coloured capture pads with permanent bevels.
slot(5,28,-5,-5,.897)
for x,z,c in [(0,.652,blue),(-.743,-.439,mint),(.743,-.439,scarlet)]:
    y=.865*z
    for m,r,lo,hi in [(navy,.763,-.47,.03),(steel,.749,-.345,-.199),(c,.735,-.163,.139),
                      (white,.556,.103,.227),(c,.468,.223,.306)]:
        tube(m,(x,y,z+lo),(x,y,z+hi),r,.039,6)
    tube(white,(x,y,z+.27),(x,y,z+.417),.113,.021,12)
    ball(c,x,z+.475,.161,y)
# 06. Gold collectible.
slot(6,-12,-24,-11,1.054)
star(gold,0,-.047,1.332,.026,.682,.132)
star(yellow,0,-.047,1.159,-.269,.351,.092)
star(white,0,-.047,.585,-.468,.09,.026)
star(orange,0,-.047,.402,-.52,.098,.021)
for x,z in [(-.854,.85),(.969,-.534)]:
    ball(white,x,z,.124,-.14)
# 07. Fizz bomb with burning wick.
slot(7,7,-13,24,.951)
ball(violet,0,-.243,1.018)
tube(black,(0,0,-.34),(0,0,-.123),1.022,.031,64)
tube(pink,(0,0,-.306),(0,0,-.157),1.035,.03,64)
tube(navy,(0,0,.611),(0,0,.983),.412)
tube(gold,(0,0,.797),(0,0,.942),.435)
tube(white,(0,0,.876),(0,0,1.18),.14)
tube(white,(0,0,1.145),(.355,0,1.289),.142)
star(orange,.487,1.318,.43,0,.17,.047,.46)
star(yellow,.487,1.318,.309,-.1,.16,.025,.5)
disk(gold,0,-.202,.478,.12,-.956)
disk(black,0,-.202,.408,.08,-1.055)
star(white,0,-.202,.314,-1.114,.082,.024)
# 08. Compact, water-powered blaster.
slot(8,9,23,-24,.945)
bar(navy,-.49,-.464,.54,1.384,.564,0,.114,13)
bar(mint,-.559,-.535,.569,.742,.597,0,.108,13)
bar(gold,-.672,-1.042,.649,.252,.64,0,.08,13)
bar(white,-.335,.163,1.822,.821,.846,0,.244)
bar(mint,-.314,.158,1.922,.554,.882,0,.196)
tube(navy,(.224,0,.151),(1.339,0,.151),.394)
tube(white,(.477,0,.151),(.837,0,.151),.466)
tube(gold,(.858,0,.151),(1.082,0,.151),.474)
tube(sea,(1.151,0,.151),(1.389,0,.151),.32)
tube(black,(1.351,0,.151),(1.428,0,.151),.24)
tube(sky,(1.382,0,.151),(1.443,0,.151),.142)
bar(navy,-.34,.632,.714,.352,.449)
bar(lime,-.36,.834,.964,.445,.491,0,.169)
disk(gold,-.363,.157,.371,.152,-.456)
star(white,-.363,.157,.289,-.551,.112,.036)
# 09. Paint roller, with a bent steel axle.
slot(9,-8,-19,23,.97)
tube(navy,(-1.079,0,.685),(1.101,0,.685),.339)
tube(pink,(-1.161,0,.685),(.989,0,.685),.497,.074,64)
tube(white,(-1.213,0,.685),(-1.102,0,.685),.418)
tube(scarlet,(-1.251,0,.685),(-1.191,0,.685),.297)
tube(steel,(1.03,0,.685),(1.295,0,.685),.093)
for a,b in [((1.283,0,.685),(1.283,0,-.026)),((1.283,0,-.026),(0,0,-.187)),((0,0,-.187),(0,0,-.599))]:
    tube(steel,a,b,.101)
    ball(steel,a[0],a[2],.101)
tube(navy,(0,0,-1.316),(0,0,-.439),.232)
tube(yellow,(0,0,-1.26),(0,0,-.648),.236)
tube(gold,(0,0,-.549),(0,0,-.396),.269)
for x,l in [(-.916,.385),(-.55,.139),(.585,.284)]:
    ball(pink,x,.19,.157,-.127,.144,l)
# 10. A star marks the individual scope.
slot(10,-9,23,12,1.026)
lens(violet,lilac,True)
# 11. Bounty jewel.
slot(11,13,16,-10,.969)
disk(gold,0,0,1.204,.568,.24,.087)
disk(white,0,0,1.123,.126,-.011,.037)
disk(sea,0,0,1.015,.214,-.111)
ring(mint,0,0,.949,.028,-.226)
for i in range(14):
    a=i*pi/7
    ball(gold,1.074*sin(a),1.074*cos(a),.063,-.079)
corners=[(-1.219,.352),(-.727,.859),(.727,.859),(1.219,.352),(0,-1.077)]
polygon(navy,corners,.243,-.334,.045)
points=[(x*.946,-.479,z*.946) for x,z in corners]+[(-.45,-.841,.273),(.45,-.841,.273),(0,-.752,.775)]
for idx,m in [([0,1,5],sky),([1,7,5],white),([7,5,6],sky),([2,6,7],mint),
              ([2,3,6],white),([0,4,5],mint),([4,6,5],sea),([4,3,6],mint)]:
    mesh=bpy.data.meshes.new('Facet')
    mesh.from_pydata([points[i] for i in idx],[],[(0,1,2)])
    ob=bpy.data.objects.new('Facet',mesh)
    s.collection.objects.link(ob)
    finish(ob,m,smooth=False)
star(white,-.895,.816,.303,-.604,.15,.02,.42)

bpy.ops.object.select_all(action='DESELECT')
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'SodaBadges.blend'),compress=True)
bpy.ops.render.render(write_still=True)
