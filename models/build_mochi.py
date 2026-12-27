"""Build the original soda-powered mascot and export the runtime puppet.
Run Blender in background mode with --factory-startup --python build_mochi.py.
The editable file retains individual components. The GLB batches them by pivot.
"""
import math
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / "public" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("Blue hour")
scene.world.color = (0.45, 0.55, 0.75)
scene.render.engine = "CYCLES"
scene.cycles.samples = 32
scene.render.resolution_x = scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
PI = math.pi
DISTANT = globals().get("MOCHI_DISTANCE", False)


def srgb(hex_string):
    def linear(value):
        v = int(value, 16) / 255
        return v / 12.92 if v <= 0.04045 else ((v + .055) / 1.055) ** 2.4

    return tuple(linear(hex_string[n:n + 2]) for n in (0, 2, 4)) + (1.0,)


def enamel(name, value, roughness=.32, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = srgb(value)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = m.diffuse_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metal
    return m


soda = enamel("Soda", "0FD5CB", .27)
edge = enamel("DeepSoda", "0088AB", .32)
light = enamel("Foam", "A4FFF1", .25)
shell = enamel("Porcelain", "F2EFE6", .27)
steel = enamel("Steel", "CFD6D9", .22, .89)
gunmetal = enamel("Gunmetal", "424C56", .31, .72)
copper = enamel("Brass", "D89232", .245, .78)
gasket = enamel("Gasket", "19212B", .72)
cloth = enamel("Canvas", "F7A92F", .69)
visor = enamel("Visor", "142643", .21, .06)
rubber = enamel("Rubber", "232B36", .63)
lemon = enamel("Lemon", "FFB31F", .265, .12)
peach = enamel("Cheek", "FF827F", .34)
rose = enamel("Coral lining", "CE4354", .48)
navy = enamel("Marine", "164471", .31, .16)
pearl = enamel("Pearlescent", "B0F4FF", .18, .28)
eye = enamel("EyeLight", "C2FFFF", .22)
glint = enamel("Spark", "FFFFFF", .25)
parts = {}
origins = {}


def group(name, xyz):
    global current
    current = name
    parts[name] = []
    origins[name] = xyz


def style(obj, name, material, smooth=True):
    obj.name = name
    obj.data.materials.append(material)
    for polygon in obj.data.polygons:
        polygon.use_smooth = smooth
    parts[current].append(obj)
    return obj


def component(name, xyz, generator, **kwargs):
    """Build without changing the selection or re-evaluating the entire rig."""
    mesh=bpy.data.meshes.new(name)
    bm=bmesh.new()
    try:
        generator(bm,**kwargs)
        bm.to_mesh(mesh)
    finally:
        bm.free()
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    obj.location=xyz
    scene.collection.objects.link(obj)
    return obj


def orb(name, xyz, radii, material, seg=20, rows=12):
    if DISTANT:
        seg,rows=(28,16) if max(radii)>.52 else (16,9) if max(radii)>.27 else (
                 (10,6) if max(radii)>.063 else (8,5))
    obj=component(name,xyz,bmesh.ops.create_uvsphere,u_segments=seg,v_segments=rows,radius=1)
    obj.scale=radii
    return style(obj,name,material)


def softened(obj, bevel, segments=3):
    if bevel and not DISTANT:
        mod = obj.modifiers.new("Candy edges", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.harden_normals = True
        mod = obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
    return obj


def block(name, xyz, size, material, bevel=.04):
    obj=component(name,xyz,bmesh.ops.create_cube,size=1)
    for vertex in obj.data.vertices:
        vertex.co=Vector((vertex.co.x*size[0],vertex.co.y*size[1],vertex.co.z*size[2]))
    style(obj,name,material,not DISTANT)
    return softened(obj,min(bevel,min(size)*.48),5 if bevel>=.07 else 3)


def tube(name, a, b, radius, material, bevel=.012, sides=20):
    if radius >= .13 and sides == 20:
        sides = 32
    if DISTANT:
        sides=16 if radius>=.16 else 12 if radius>.08 else 7
    v = Vector(b) - Vector(a)
    obj=component(name,(Vector(a)+Vector(b))*.5,bmesh.ops.create_cone,
                  cap_ends=True, cap_tris=False, segments=sides, radius1=radius,
                  radius2=radius, depth=v.length)
    obj.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    style(obj, name, material)
    for p in obj.data.polygons:
        p.use_smooth=len(p.vertices)==4
    return softened(obj, min(radius * .35, bevel, v.length * .4), 2)


def path(name, points, radius, material):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 5
    data.bevel_depth = radius
    data.bevel_resolution = 2
    data.use_fill_caps = True
    spline = data.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, position in zip(spline.bezier_points, points):
        point.co = position
        point.handle_left_type = point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    parts[current].append(obj)
    return obj


def surface(name, rings, coats, flip=False, closed=True, ends=True):
    """A sequence of shaped loops. Each pair shares its boundary and normals."""
    if DISTANT:
        if len(rings[0])>18:
            step=3 if len(rings[0])>=36 else 2
            rings=[loop[::step] for loop in rings]
        # Keep the first and last cross-sections. Preserve the individual
        # iris layers, glove palm, scarf and instrument spindle.
        if len(rings)>=14 and not name.startswith("Helmet coach"):
            keys=list(range(0,len(rings)-1,2))+[len(rings)-1]
            rings=[rings[i] for i in keys]
            coats=[coats[i-1] for i in keys[1:]]
    size = len(rings[0])
    assert len(coats) == len(rings) - 1 and all(len(row) == size for row in rings)
    faces, finishes = [], []
    for i, paint in enumerate(coats):
        for j in range(size if closed else size-1):
            a, b = i*size+j, i*size+(j+1) % size
            faces.append((a,b,b+size,a+size))
            finishes.append(paint)
    if ends:
        last = size * (len(rings)-1)
        faces.extend([tuple(reversed(range(size))),tuple(range(last,last+size))])
        finishes.extend([coats[0],coats[-1]])
    if flip:
        faces = [tuple(reversed(f)) for f in faces]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([v for loop in rings for v in loop], [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    style(obj,name,coats[0])
    palette = [coats[0]]
    for polygon, mat in zip(mesh.polygons, finishes):
        if mat not in palette:
            palette.append(mat)
            mesh.materials.append(mat)
        polygon.material_index = palette.index(mat)
    if ends:
        for p in mesh.polygons[-2:]:
            p.use_smooth = False
    return obj


def turned(name, origin, axis, profile, count=32):
    """Spin one machined profile along an axis. Each entry ends one lathe cut."""
    normal = Vector(axis).normalized()
    u = normal.orthogonal().normalized()
    v = normal.cross(u)
    vectors = [u*math.cos(2*PI*i/count) + v*math.sin(2*PI*i/count) for i in range(count)]
    rings = [[Vector(origin)+normal*d+r*ray for ray in vectors] for d,r,_ in profile]
    return surface(name,rings,[m for _,_,m in profile[1:]])


def cord(name, points, radius, mat, detail=3, loop=False):
    c = path(name,points,radius,mat)
    c.data.resolution_u = detail
    c.data.bevel_resolution = 1
    c.data.splines[0].use_cyclic_u = loop
    return c


def bead(name, p, scale, mat):
    return orb(name,p,scale,mat,12,7)


def ear(s):
    """A swept shell with a rolled cream lip, recessed lining and rear speaker."""
    corners = [(.155,1.877),(.724,1.761),(.662,2.404)]
    centre = Vector((.515,2.008))
    outline = []
    for i, c in enumerate(corners):
        p = Vector(c)
        a, b = [p.lerp(Vector(corners[(i+n) % 3]), .248 if i == 2 else .218)
                for n in (-1,1)]
        for j in range(8):
            t = j/7
            outline.append(a*(1-t)**2 + p*(2*t*(1-t)) + b*t*t)
        end = b.lerp(Vector(corners[(i+1) % 3]),.46)
        outline.append(end + (end-centre).normalized()*.013)
    def rim(r, depth):
        row = []
        for p in outline:
            x,z = centre.lerp(p,r)
            # Angle the ear back, taper it towards the tip and cant it outwards.
            pitch = (z-2)*.31 - (x-.5)*.105
            row.append((s*x,depth*(1-(z-2)*.61)+pitch,z))
        return row
    profile = [
        (.18,.071,None), (.53,.083,edge), (.594,.096,edge), (.624,.124,gasket),
        (.655,.127,steel), (.744,.137,shell), (.847,.124,soda),
        (.943,.088,soda), (.984,.055,soda), (1,.022,soda),
        (.998,.004,edge), (.993,-.012,copper), (.988,-.022,edge),
        (.976,-.099,soda), (.958,-.142,soda), (.906,-.181,soda),
        (.818,-.207,soda), (.763,-.212,soda), (.728,-.216,shell),
        (.679,-.217,shell), (.644,-.211,shell), (.616,-.196,shell),
        (.60,-.181,copper), (.573,-.15,rose), (.52,-.138,rose),
        (.396,-.153,peach), (.345,-.157,peach), (.304,-.147,rose),
        (.25,-.162,peach), (.107,-.171,peach)]
    surface("Radio ear • rolled ceramic cup",[rim(r,d) for r,d,_ in profile],
            [m for _,_,m in profile[1:]],flip=s<0)
    # Sunk rear louvres, angled along the shell. A short bridge at the bottom
    # actually mates the ear to the casing, even from a low camera.
    for n in range(3):
        z=1.961+.052*n
        ends = (.421+n*.045,.585)
        def vent(x):
            return (s*x,.087+(z-2)*.29-(x-.5)*.105,z+.18*(x-.52))
        tube("Rear louvre",vent(ends[0]),vent(ends[1]),.012,gasket,.004,10)
        cord("Signal strip",[Vector(vent(x))+Vector((0,.007,.007)) for x in ends],.0036,light,2)
    for n in range(2):
        x,z=.585+n*.029,2.188-.048*n
        bead("Coral stitch",(s*x,-.123+(z-2)*.32,z),(.013,.011,.019),shell)
    orb("Ear seat",(s*.475,.016,1.861),(.178,.194,.095),soda,24,12).rotation_euler.y=s*.52
    for off in (-.015,.021):
        x,z=.647,1.899+off
        bead("Ear latch",(s*x,-.165,z),(.022,.019,.018),steel)


def headset(s):
    # The driver, cushion, compression ring and enamel face share an axis.
    turned("Monitor • pad and driver",(0,-.012,1.395),(s,0,0),[
        (.599,.176,None),(.644,.21,edge),(.682,.222,gasket),(.707,.224,rubber),
        (.722,.216,rubber),(.727,.206,gasket),(.733,.211,steel),
        (.749,.212,steel),(.756,.211,gunmetal),(.764,.207,shell),
        (.779,.196,shell),(.786,.18,shell),(.788,.167,shell),(.780,.164,copper),
        (.777,.151,gasket),(.782,.147,soda),(.797,.14,soda),
        (.805,.124,edge),(.808,.117,gunmetal),(.812,.112,copper),
        (.819,.107,lemon),(.824,.097,lemon),(.825,.089,shell),
        (.822,.08,shell),(.825,.069,edge),(.827,.02,edge)],44)
    # Paw-print enamel with three pads. Signal ring segments stand proud of
    # the driver, while the two bolts are the pivot of the wire headband.
    bead("Headset paw",(s*.829,-.012,1.373),(.009,.039,.024),shell)
    for i in (-1,0,1):
        bead("Paw toe",(s*.829,-.012+.035*i,1.434-abs(i)*.019),(.009,.013,.016),shell)
    for i in range(4):
        a=i*PI/2
        pts=[(s*.783,-.012+.157*math.cos(a+.23+t*.22),
              1.395+.157*math.sin(a+.23+t*.22)) for t in range(6)]
        cord("Headset equaliser",pts,.007,light,2)
    for j in (-1,1):
        pivot=(s*.79,-.012+j*.179,1.395)
        turned("Yoke pivot",pivot,(s,0,0),[(-.035,.031,None),(.001,.034,gunmetal),
               (.006,.03,steel),(.011,.026,steel),(.012,.018,copper)],16)
        fastener((s*.802,pivot[1],1.395),(s,0,0),.015)
        wire=[(s*.779,-.012+j*.183,1.4),(s*.762,-.012+j*.195,1.489),
              (s*.731,-.012+j*.13,1.603),(s*.686,-.012+j*.041,1.683),
              (s*.632,-.012+j*.02,1.773)]
        cord("Floating yoke",wire,.021,gunmetal,4)
        cord("Yoke trim",[(x+s*.017,y,z) for x,y,z in wire],.0065,steel,3)
    shoe=block("Headband guide",(.674*s,-.012,1.73),(.075,.128,.122),shell,.029)
    shoe.rotation_euler.y=-s*.5
    fastener((.706*s,-.012,1.748),(s,0,.5),.021)
    cord("Ear cable",[(s*.713,.14,1.294),(s*.693,.156,1.198),
         (s*.638,.149,1.149),(s*.576,.14,1.113)],.017,rubber,4)
    tube("Cable relief",(s*.716,.14,1.295),(s*.703,.15,1.229),.031,copper,.007,14)


def crown():
    """Painted brow, longitudinal shell panels and curved rear service door."""
    def sample(x,angle,h):
        r=math.sqrt(max(0,1-(x/.755)**2))
        return (x, (.597+h)*r*math.sin(angle),1.478+(.589+h)*r*math.cos(angle))
    for side in (-1,1):
        # A rolled racing stripe wraps all the way over the head. It tapers
        # away before the LED display and follows the curvature of the shell.
        profile=[(.041,.003,None),(.046,.008,edge),(.057,.011,light),(.105,.012,shell),
                 (.116,.011,shell),(.125,.007,light),(.127,.002,edge),(.136,.003,soda),
                 (.146,.008,copper),(.151,.007,lemon),(.154,.001,edge)]
        rows=[]
        for x,h,_ in profile:
            row=[]
            for i in range(33):
                u=i/32
                a=-.836+(1.975-abs(x-.091)*1.65)*u
                v=x*(1-.19*math.sin(u*PI)+.20*math.sin(2*u*PI))
                row.append(sample(side*v,a,h*(1 if i!=32 else 0)))
            rows.append(row)
        surface("Helmet coach line",rows,[m for _,_,m in profile[1:]],flip=side>0,closed=False,ends=False)
        # An angled rear panel separates the ceramic lower shell visually.
        braid=[]
        for i in range(12):
            t=i/11
            x=.204+.391*t
            a=1.087-.452*t+.026*math.sin(t*PI)
            braid.append(sample(side*x,a,.001))
        cord("Crown seam",braid,.005,edge,2)
    # Matching rear and front badges are centred between the stripes.
    for a in (-.587,1.048):
        n=Vector((0,math.sin(a),math.cos(a)))
        p=Vector(sample(0,a,.005))
        turned("Pilot crest",p,n,[(-.014,.063,None),(.002,.069,edge),(.011,.068,copper),
            (.015,.061,lemon),(.014,.055,shell),(.017,.05,shell)],28)
        crest=star("Captain's star",p+n*.023,.049,lemon,-.24)
        crest.rotation_euler=Vector((0,-1,0)).rotation_difference(n).to_euler()


def star(name, xyz, radius, material, spin=0):
    """Extruded round-tipped star in the plane of the visor."""
    front = []
    for i in range(10):
        a = spin + i * PI / 5
        r = radius * (.53 if i % 2 else 1)
        front.append((-r * math.sin(a), -.014, r * math.cos(a)))
    vertices = front + [(x, .014, z) for x, _, z in front]
    faces = [tuple(range(10)), tuple(range(19, 9, -1))]
    for i in range(10):
        j = (i + 1) % 10
        faces.append((j, i, i + 10, j + 10))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = xyz
    scene.collection.objects.link(obj)
    return softened(style(obj, name, material), .009, 3)


def faceplate():
    """Join the lens, rolled porcelain lip and dark seal along shared loops."""
    seg = 36 if DISTANT else 88
    center = 1.457
    vertices = [(0, -.71, center)]
    faces, materials = [], []
    previous = None

    def ring(width, height, y, slot):
        nonlocal previous
        start = len(vertices)
        for i in range(seg):
            a = i * 2 * PI / seg
            vertices.append((width * math.cos(a), y, center + height * math.sin(a)))
        for i in range(seg):
            j = (i + 1) % seg
            face = (0, start+i, start+j) if previous is None else (
                previous+i, start+i, start+j, previous+j)
            faces.append(face)
            materials.append(slot)
        previous = start

    steps=8 if DISTANT else 15
    for k in range(1,steps+1):
        a=k*1.182/steps
        ring(.626 * math.sin(a), .409 * math.sin(a), -.414 - .296 * math.cos(a), 0)
    # A continuous rubber seal and turned aluminium bezel sit between the
    # curved glass and the painted shell. Each ring has a different finish.
    ring(.583, .382, -.524, 3)
    ring(.588, .387, -.528, 3)
    ring(.593, .392, -.530, 4)
    ring(.596, .395, -.530, 4)
    ring(.598, .397, -.526, 3)
    for width, height, y in [
        (.605, .404, -.523),
        (.628, .424, -.499), (.651, .443, -.464), (.671, .461, -.415),
        (.683, .473, -.371), (.683, .473, -.358)
    ]:
        ring(width, height, y, 1)
    for width, height, y in [
        (.688, .478, -.357), (.699, .492, -.344), (.703, .496, -.318),
        (.701, .494, -.262), (.68, .475, -.191), (.655, .454, -.118)
    ]:
        ring(width, height, y, 3 if width < .69 else 4)
    mesh = bpy.data.meshes.new("Continuous visor")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Continuous visor", mesh)
    scene.collection.objects.link(obj)
    style(obj, "Continuous visor", visor)
    mesh.materials.append(shell)
    mesh.materials.append(edge)
    mesh.materials.append(gasket)
    mesh.materials.append(steel)
    for polygon, slot in zip(mesh.polygons, materials):
        polygon.material_index = slot


def fastener(p, n, radius=.013):
    # Low-profile cap screw with a dark six-sided drive.
    v, axis = Vector(p), Vector(n).normalized()
    tube("Stainless fastener", v-axis*.004, v+axis*.004, radius, steel, .002, 12)
    tube("Hex socket", v+axis*.003, v+axis*.0046, radius*.49, gasket, 0, 6)


def trainer(sign, side):
    """An asymmetric last with a raised toe, rocker sole and real heel cup."""
    x = sign * .235
    group("Boot" + side, (x, 0, .54))
    tx = x + sign*.006
    def curve(a,power):
        return math.copysign(abs(a)**power,a)
    def shoe_loop(width, depth, y0, z0, tilt=0.0, power=.72, rocker=.0, scale=1):
        pts=[]
        for i in range(36):
            a=i*PI/18
            u,v=curve(math.cos(a),power),curve(math.sin(a),power)
            # Slightly narrower in the heel. The sole flexes up along the toe.
            dx=u*width*(1-.074*v-.052*math.exp(-7*(v-.36)**2))
            z=z0+v*tilt+rocker*(.042*max(0,-v)**3+.012*v*v)
            pts.append((tx+dx-.012*v*sign*scale,y0+depth*v,z))
        return pts
    rings=[
        (.164,.238,-.068,.019,0,.62,1,None),
        (.193,.264,-.072,.036,0,.63,.97,gasket),
        (.198,.273,-.072,.048,0,.62,.88,rubber),
        (.199,.274,-.072,.067,.002,.62,.83,rubber),
        (.198,.269,-.072,.073,.001,.62,.78,edge),
        (.201,.269,-.072,.083,.001,.62,.74,edge),
        (.204,.272,-.072,.092,.002,.62,.70,light),
        (.205,.273,-.072,.099,.002,.62,.65,shell),
        (.204,.272,-.072,.121,.006,.62,.55,shell),
        (.200,.269,-.072,.131,.005,.62,.52,shell),
        (.194,.262,-.072,.139,.005,.62,.45,steel),
        (.193,.261,-.072,.148,.007,.66,.32,edge),
        (.197,.264,-.072,.166,.008,.68,.32,soda),
        (.197,.261,-.072,.191,.011,.7,.30,soda),
        (.196,.255,-.072,.204,.013,.72,.26,soda),
        (.192,.251,-.072,.213,.014,.74,.19,light),
        (.191,.244,-.070,.221,.021,.76,.2,shell),
        (.186,.225,-.059,.238,.025,.78,.09,shell),
        (.174,.201,-.038,.253,.034,.80,.03,shell),
        (.164,.179,-.015,.286,.039,.84,0,shell),
        (.155,.161,.001,.325,.029,.88,0,shell),
        (.14,.149,.005,.336,.016,.88,0,edge)]
    surface("Skipper • rocker sole and toe",[shoe_loop(*a[:-1]) for a in rings],
            [a[-1] for a in rings[1:]])
    turned("Flex collar",(x,.012,0),(0,0,1),[
        (.289,.151,None),(.298,.164,edge),(.315,.172,soda),(.331,.175,soda),
        (.34,.177,lemon),(.350,.178,lemon),(.359,.173,soda),(.372,.16,soda),
        (.378,.148,shell),(.371,.134,shell),(.355,.128,rubber),(.35,.118,rubber),
        (.386,.121,gasket),(.402,.123,steel),(.412,.121,gunmetal),
        (.448,.124,rubber),(.52,.123,rubber),(.554,.11,gasket)])
    # Individual rubber tread islands. Each one follows the rocker underfoot.
    for j in range(6):
        t = j/5
        y=-.273+.421*t
        v=(y+.068)/.254
        z=.019+.041*max(0,-v)**3+.01*v*v
        for s in (-1,1):
            lug=block("Herringbone grip",(tx+.077*s,y,z),(.143-.027*abs(v),.051,.038),
                      gasket if j not in (0,5) else edge,.009)
            lug.rotation_euler.z=-s*.171
            lug.rotation_euler.x=-.33*max(0,-v)**2+.054*v
    # Reinforced tongue, real crossed cord laces and brass eyelets.
    tongue=orb("Mesh tongue",(tx,-.174,.271),(.106,.119,.034),edge,22,12)
    tongue.rotation_euler.x=.55
    for s in (-1,1):
        guide=[(tx+s*.14,-.22,.217),(tx+s*.111,-.2,.248),
               (tx+s*.107,-.158,.28),(tx+s*.105,-.112,.328)]
        cord("Lace stay",guide,.022,soda)
    def eyelet(s,i):
        return (tx+s*(.095-.007*i),-.205+.042*i,.259+.028*i)
    for i in range(3):
        for s in (-1,1):
            p=Vector(eyelet(s,i))
            n=Vector((.37*s,-.49,.77)).normalized()
            tube("Lace ferrule",p-n*.013,p+n*.011,.019,copper,.003,12)
            a=p+n*.013
            if i<2:
                b=Vector(eyelet(-s,i+1))+Vector((-.004*s,-.008,.014))
                mid=(a+b)*.5+Vector((0,-.01,.026+.007*s))
                cord("Braided lace",[a,mid,b],.0105,shell,4)
            else:
                cord("Lace tail",[a,(tx+s*.074,-.137,.344),(tx+s*.04,-.141,.362)],.009,shell,3)
    # Layered side supports are curved to the last, never square boxes.
    for s in (-1,1):
        track=[(tx+s*.197,-.168,.182),(tx+s*.189,-.078,.189),
               (tx+s*.174,.019,.235),(tx+s*.155,.098,.274)]
        cord("Wing support",track,.02,edge)
        cord("Wave flash",[(a+s*.011,b,c+.01) for a,b,c in track],.012,lemon if s==sign else light)
    turned("Ankle hinge",(tx,.046,.263),(sign,0,0),[
        (.137,.053,None),(.171,.057,edge),(.187,.051,steel),
        (.192,.041,gunmetal),(.194,.03,copper),(.196,.022,lemon)],20)
    fastener((tx+sign*.197,.046,.263),(sign,0,0),.012)
    # Heel guard, pull loop and reflective strips read clearly from behind.
    guard=block("Heel cap",(x,.178,.224),(.178,.047,.144),soda,.022)
    guard.rotation_euler.x=.145
    block("Heel patch",(x,.206,.192),(.132,.02,.049),edge,.009)
    for h in (-1,0,1):
        stripe=block("Reflector",(x+.036*h,.217,.191),(.018,.006,.033),light,.002)
        stripe.rotation_euler.y=-.32
    cord("Heel pull",[(x-.027,.188,.265),(x-.032,.19,.355),
         (x,.187,.394),(x+.032,.19,.355),(x+.027,.188,.265)],.014,lemon,4)
    block("Heel catch",(x,.209,.277),(.087,.024,.032),shell,.008)


for sign, side in [(-1,"R"),(1,"L")]:
    trainer(sign, side)

group("Coat", (0, 0, .63))
orb("Suit", (0, .012, .637), (.412, .331, .408), shell, 28, 16)
orb("Apron", (0, -.076, .668), (.374, .318, .285), soda, 28, 16)
tube("Hood seal", (0, 0, .858), (0, 0, 1.026), .34, rubber)
def kerchief():
    """Turned hems and two free ends folded into the side knot. The whole
    accessory stays in one removable draw when the player wears a coat."""
    hem = enamel("CanvasHem","FFF4CB",.66)
    fold = enamel("CanvasFold","EC641B",.75)
    clasps = enamel("CanvasBrooch","1C5A6E",.36,.38)
    rings = []
    def band(a,rx,ry,z):
        gather=.012*math.cos(a*3+.12)+.006*math.cos(a*8+.75)
        roll=.026*math.sin(a-.18)-.024*math.cos(2*a+.14)
        return ((rx+gather)*math.sin(a),-.01-(ry+gather)*math.cos(a),
                z+roll+(.9-z)*.091*math.sin(4*a+z*21))
    profile = [(.379,.29,.872,None),(.426,.38,.848,fold),(.444,.407,.854,cloth),
        (.46,.414,.865,fold),(.47,.419,.875,cloth),(.474,.421,.887,hem),
        (.475,.421,.91,cloth),(.455,.405,.932,cloth),(.451,.397,.941,fold),
        (.466,.407,.961,cloth),(.465,.392,.986,cloth),(.434,.374,1.016,cloth),
        (.377,.335,1.019,fold),(.327,.305,1.005,cloth)]
    for x,y,z,_ in profile:
        rings.append([band(i*PI/26,x,y,z) for i in range(52)])
    surface("Sailcloth • gathered collar",rings,[p[-1] for p in profile[1:]])
    # The pointed tails are not scaled balls. Elliptic sections fold down
    # to a point, with a tucked middle and two contrasting woven stripes.
    for off in (0,1):
        loops=[]
        poses=[(.04,.009,None),(.18,.047,cloth),(.266,.055,hem),(.32,.058,cloth),
            (.355,.06,hem),(.58,.067,cloth),(.78,.047,cloth),(.90,.04,fold),(1,.036,cloth)]
        for n,width,_ in poses:
            q=1-n
            centre=Vector((.313+(.19 if off else -.031)*q-.036*math.sin(PI*q),
                           -.329-(.002 if off else .09)*q-.039*math.sin(PI*q),
                           .922-(.157 if off else .306)*q+.021*math.sin(PI*q)))
            ring=[]
            for i in range(16):
                a=PI*i/8
                u=width*math.cos(a)
                v=.022*math.sin(a)+.011*math.cos(a*2+q*3)
                ring.append(centre+Vector((u*(.7 if off else 1)-v*.3,
                    v+u*.22,u*(.86 if off else -.1))))
            loops.append(ring)
        surface("Folded scarf tail",loops,[p[-1] for p in poses[1:]])
    knot=orb("Reef knot",(.322,-.349,.915),(.095,.078,.082),cloth)
    knot.rotation_euler.y=-.29
    cord("Knot fold",[(.25,-.39,.891),(.316,-.43,.932),(.385,-.392,.953)],.012,fold)
    p=Vector((.346,-.411,.915))
    turned("Scarf slider",p,(.29,-1,-.12),[(-.019,.049,None),(.006,.048,clasps),
          (.014,.042,clasps),(.017,.036,hem),(.018,.03,cloth)],22)
    bead("Scarf stud",(.354,-.437,.913),(.017,.009,.017),hem)


kerchief()
# The contoured shoulder straps sit inside all five removable costumes.
for side in (-1,1):
    strap=[(side*.304,-.188,.858),(side*.248,-.298,.779),
           (side*.218,-.324,.678),(side*.203,-.304,.559),(side*.178,-.245,.46),(side*.137,-.191,.404)]
    cord("Flight harness",strap,.034,navy)
    cord("Harness piping",[(x-side*.021,y-.018,z) for x,y,z in strap],.009,light)
    clip=block("Strap slider",(side*.221,-.352,.67),(.078,.021,.067),copper,.008)
    clip.rotation_euler.y=side*.24
    buckle=block("Strap guide",(side*.221,-.364,.67),(.041,.016,.033),gunmetal,.006)
    buckle.rotation_euler.y=side*.24
    cord("Chest chevron",[(side*.127,-.371,.604),(side*.087,-.361,.563),
         (0,-.348,.518)],.009,shell)
cord("Waist welt",[(.339*math.sin(a*PI/12),.01-.275*math.cos(a*PI/12),
     .422+.011*math.sin(a*PI/6)) for a in range(24)],.017,edge,3,True)

tube("Badge rim", (0, -.365, .685), (0, -.411, .685), .126, steel, .016, 32)
tube("Chest patch", (0, -.4, .685), (0, -.43, .685), .109, shell, .013, 32)
star("Star pin", (0, -.433, .685), .092, lemon, -.19)
for x in [-.182, .182]:
    orb("Stud", (x, -.35, .73), (.022, .012, .022), light, 12, 8)
# Citrus emblem and two locking straps on the canister.
block("Harness", (0, .283, .778), (.588, .27, .605), rubber, .091)
tube("Can", (0, .53, .456), (0, .53, 1.158), .268, soda, .036, 28)
for z in [.452, 1.13]:
    tube("Can seam", (0, .53, z-.033), (0, .53, z+.042), .284, steel)
tube("Lid", (0, .53, 1.166), (0, .53, 1.23), .19, lemon)
tube("Pop tab", (0, .53, 1.204), (0, .53, 1.263), .096, rubber)
tube("Can stripe", (0, .53, .521), (0, .53, .582), .272, edge)
# The enamel scale makes the canister a readable instrument from the chase
# camera. Its needle is driven by the same charge as the helmet light bar.
scale_face = enamel("GaugeFace","FAE4AC",.33,.05)
turned("Pressure • plated bezel",(0,0,.83),(0,1,0),[
    (.709,.124,None),(.735,.168,edge),(.778,.182,gasket),(.79,.184,rubber),
    (.808,.182,gunmetal),(.817,.177,copper),(.824,.17,lemon),
    (.823,.163,shell),(.826,.149,shell),(.823,.145,steel),
    (.815,.14,gunmetal),(.811,.135,gasket)],52)
tube("Pressure dial",(0,.80,.83),(0,.815,.83),.135,scale_face,0,48)
for k in range(17):
    a=(k/16-.5)*4.47
    x,z=math.sin(a),math.cos(a)
    color=rose if k>=13 else (navy if k%4==0 else edge)
    length=.028 if k%4==0 else .015
    tick=block("Pressure index",(x*(.129-length/2),.818,.83+z*(.129-length/2)),
               (.011 if k%4==0 else .007,.006,length),color,.001)
    tick.rotation_euler.y=a
for k in range(6):
    a=(k+.5)*PI/3
    fastener((.157*math.sin(a),.826,.83+.157*math.cos(a)),(0,1,0),.009)
turned("Needle arbor",(0,.815,.83),(0,1,0),[
    (0,.023,None),(.008,.024,gunmetal),(.015,.019,copper),(.016,.011,lemon)],16)
# A tiny raised citrus slice sits below the scale at six o'clock.
tube("Mandarin seal",(0,.813,.753),(0,.824,.753),.043,lemon,.005,24)
for a in (0,PI/3,2*PI/3):
    delta=Vector((math.sin(a)*.038,0,math.cos(a)*.038))
    p=Vector((0,.824,.753))
    tube("Mandarin pith",p-delta,p+delta,.0036,shell,.001,8)

for z in [.555,1.063]:
    tube("Tank strap", (0,.53,z-.027), (0,.53,z+.027),.276,gunmetal,.004,32)
    tube("Tank strap edge", (0,.53,z+.018), (0,.53,z+.029),.279,steel,.003,32)
    block("Catch", (0,.804,z), (.103,.034,.068),steel,.009)
    block("Toggle", (0,.829,z), (.056,.016,.043),rubber,.005)
    for side in [-1,1]:
        fastener((side*.08,.795,z),(side*.27,.96,0))
for side in [-1,1]:
    x=.294*side
    tube("Supply pipe", (x,.502,.659),(x,.502,.976),.028,steel,.005,16)
    for z in [.641,.976]:
        tube("Swage", (x,.502,z-.033),(x,.502,z+.033),.043,copper,.004,12)
        tube("Clamp", (x,.502,z-.015),(x,.502,z+.015),.046,gunmetal,0,8)
    fastener((.198*side,-.34,.716),(side*.4,-1,0),.014)
# Pressurised cartridge. Two amber fluid sight tubes flank the can.
brine=enamel("Amber resin","FFA52B",.165,.25)
for side in [-1,1]:
    x=.224*side
    y=.714
    tube("Sight gauge shell",(x,y,.627),(x,y,1.003),.033,gunmetal,.004,14)
    tube("Amber gauge",(x+.015*side,y+.014,.68),(x+.015*side,y+.014,.965),.023,brine,.005,14)
    for z in [.65,.984]:
        tube("Sight gauge ferrule",(x,y,z-.023),(x,y,z+.023),.045,steel,.005,16)
        tube("Copper flare nut",(x,y,z-.01),(x,y,z+.01),.049,copper,.002,6)
    for i in range(4):
        z=.718+.059*i
        tube("Etched index",(x+.015*side,y+.014,z),(x+.015*side,y+.014,z+.006),.024,edge,0,12)
    # Tapered reflective trim on the harness.
    tie=block("Harness webbing",(.368*side,.207,.729),(.07,.123,.412),gasket,.017)
    tie.rotation_euler.y=-side*.232
    for z in [.676,.743]:
        belt=block("Harness weave",(.377*side,.27,z),(.072,.014,.025),lemon,.003)
        belt.rotation_euler.y=-side*.232
for n in range(2):
    z=.611+n*.403
    tube("Can shadow seam",(0,.53,z),(0,.53,z+.01),.271,edge,0,36)
# Curved outriggers and bumpers keep the two gauges off the ground.
for s in (-1,1):
    cord("Tank guard",[(s*.158,.692,.47),(s*.266,.662,.523),(s*.312,.616,.643),
         (s*.324,.594,.824),(s*.298,.63,.997),(s*.236,.683,1.114),
         (s*.12,.745,1.137)],.024,shell,4)
    cord("Tank grip",[(s*.318,.616,.688),(s*.324,.601,.823),
         (s*.31,.623,.927)],.027,edge,4)
    for z in (.485,1.157):
        plate=block("Bumper inset",(.139*s,.771,z),(.135,.024,.032),edge,.008)
        plate.rotation_euler.z=-s*.52
        for i in range(3):
            x=(.101+.032*i)*s
            mark=block("Tank hash",(x,.53+math.sqrt(.29**2-x*x),z),
                       (.015,.011,.026),light,.003)
            mark.rotation_euler.z=-s*.49
            mark.rotation_euler.y=-.31

# A swept elbow replaces the exposed pipe end. Corrugated sections follow
# the actual centreline rather than intersecting straight cylinders.
feed=[(-.108,.682,.473),(-.248,.71,.425),(-.394,.623,.426),(-.523,.458,.507),
      (-.613,.273,.592),(-.637,.1,.649),(-.629,-.095,.7)]
cord("Return hose",feed,.05,rubber,5)
origin=Vector(feed[0])
axis=(Vector(feed[1])-origin).normalized()
turned("Supply valve",origin,axis,[
    (-.02,.076,None),(.044,.082,steel),(.065,.082,gunmetal),
    (.074,.078,copper),(.115,.072,copper),(.128,.063,steel),(.161,.059,rubber)],16)
for j in range(1,len(feed)-1):
    a,b=Vector(feed[j]),Vector(feed[j+1])
    v=(b-a).normalized()
    for k in range(4):
        p=a.lerp(b,(k+.5)/4)
        tube("Flexible rib",p-v*.008,p+v*.008,.056,
             copper if k==0 and j in (1,5) else gunmetal,.003,12)
turned("Glove coupling",feed[-1],(0,1,-.18),[
    (-.04,.079,None),(.046,.086,edge),(.082,.079,gunmetal),
    (.094,.068,steel),(.101,.061,gunmetal)],18)

group("Helmet", (0, 0, 1.295))
orb("Mochi helmet", (0, 0, 1.478), (.755, .597, .589), soda, 56, 32)
for sign in [-1,1]:
    ear(sign)
    headset(sign)
crown()
star("Lucky star", (.572, -.248, 1.938), .083, lemon, -.25)
bead("Pearl on ear",(.642,-.203,2.018),(.024,.021,.024),shell)
# A wave of fizz hugs the back of the helmet during the chase camera view.
for offset, width, paint in [(0, .022, light), (-.055, .009, edge)]:
    points = []
    for i in range(13):
        a = (i / 12 - .5) * 2.72
        z = 1.378 + .081 * math.sin(3.75*a + .32) + offset
        r = math.sqrt(1 - ((z - 1.478) / .589)**2)
        points.append((.755 * r * math.sin(a), .597 * r * math.cos(a), z))
    path("Fizz stripe", points, width, paint)

# Pillow-like visor with a broad forehead and a tiny cat smile.
faceplate()
for angle in [24,58,122,156,204,238,302,336]:
    a=math.radians(angle)
    x,z=.637*math.cos(a),.433*math.sin(a)
    fastener((x,-.484,1.457+z),(.75*math.cos(a),-1,.86*math.sin(a)), .0125)
for ring_y, rad, mat in [(.077,.0058,gasket),(.09,.003,steel)]:
    r=math.sqrt(1-(ring_y/.597)**2)
    data=[(.755*r*math.cos(a*math.pi/12),ring_y,1.478+.589*r*math.sin(a*math.pi/12)) for a in range(24)]
    seam=path("Shell parting line",data,rad,mat)
    seam.data.splines[0].use_cyclic_u=True
# Recesses follow the lens tangent. On a large display the little triple
# highlights and the eyebrow vents are visible without flattening the face.
for sign in [-1,1]:
    cheek = orb("Blush",(sign*.386,-.639,1.344),(.084,.021,.042),peach,28,14)
    cheek.rotation_euler[2] = sign*.38
    cheek.rotation_euler[0] = .229
    for k in (-1,0,1):
        shift=.029*k
        p=(sign*.386+shift,-.66+sign*shift*.39+.003*abs(k),1.347)
        streak=bead("Rosy streak",p,(.006,.004,.018-.005*abs(k)),shell)
        streak.rotation_euler[1]=.43
        streak.rotation_euler[2]=sign*.395
    # The brow and chin inset surrounds are strips turned over the existing
    # visor mould. The white porcelain band remains continuous between them.
    for q in (1,-1):
        span=(.55,1.047) if q>0 else (.34,.708)
        width=[(.609,.409,-.519,None),(.612,.411,-.522,edge),(.622,.419,-.519,soda),
               (.632,.427,-.507,light),(.64,.432,-.487,soda),(.639,.432,-.473,edge)]
        rails=[]
        for w,h,d,_ in width:
            rail=[]
            for i in range(14):
                t=i/13
                a=span[0]+(span[1]-span[0])*t+(w-.61)*.98
                rail.append((sign*w*math.cos(a),d+.009*(2*t-1)**8,1.457+q*h*math.sin(a)))
            rails.append(rail)
        surface("Visor accent",rails,[p[-1] for p in width[1:]],
                flip=sign*q>0,closed=False,ends=False)
    # Three subtle LEDs bring the glass over to the yoke.
    for i in range(3):
        a=.021+.081*i
        x=sign*.624*math.cos(a)
        led=bead("Running lamp",(x,-.508,1.457+.421*math.sin(a)),(.008,.009,.012),
                 lemon if i==0 else edge)
        led.rotation_euler.y=sign*a
points=[(-.105,-.698,1.356),(-.071,-.702,1.322),(-.041,-.703,1.322),
        (0,-.711,1.352),(.041,-.703,1.322),(.071,-.702,1.322),(.105,-.698,1.356)]
path("Happy mouth",points,.0125,eye)
for p in [points[0],points[-1]]:
    bead("Smile corner",p,(.0125,.0125,.0125),eye)
# Small pearl nose and its reflected highlight.
orb("Nose",(0,-.71,1.386),(.034,.013,.019),light,16,10)
bead("Nose gleam",(-.01,-.722,1.391),(.01,.005,.005),glint)

for j in range(5):
    x=-.41+.044*j
    z=1.643+.04*(j/4)+.006*math.cos(j*.8)
    def vent_position(alt):
        return (x,.598*math.sqrt(1-(x/.755)**2-((alt-1.478)/.589)**2),alt)
    path("Heat sink slots",[vent_position(z+off) for off in [-.055,0,.055]],.009, gasket)
for side in [-1,1]:
    for alt in [1.31,1.615]:
        x=side*.519
        y=.597*math.sqrt(1-(x/.755)**2-((alt-1.478)/.589)**2)
        fastener((x,y,alt),(x/.755**2,y/.597**2,(alt-1.478)/.589**2),.019)
# A shallow curved instrument panel with individual diffuser lenses. Its eight
# recessed lights track the player's ink or bolt charge in the chase camera.
indicator = enamel("ChargeCells", "8FFFE2", .235)
for i in range(8):
    x=(i-3.5)*.043
    z=1.565
    y=.597*math.sqrt(1-(x/.755)**2-((z-1.478)/.589)**2)
    up=Vector((x/.755**2,y/.597**2,(z-1.478)/.589**2)).normalized()
    rot=Vector((0,1,0)).rotation_difference(up).to_euler()
    for desc,mat,depth,sizes,r in [
        ("Meter rail",gunmetal,.001,(.046,.021,.078),.004),
        ("Light trap",gasket,.013,(.044,.011,.065),.004),
        ("Charge diode",indicator,.02,(.033,.012,.048),.004)]:
        led=block(desc,Vector((x,y,z))+up*depth,sizes,mat,r)
        led.rotation_euler=rot
for side in [-1,1]:
    cap=block("Bracket",(.181*side,.576,1.565),(.024,.03,.078),steel,.005)
    cap.rotation_euler.z=-side*.19
    fastener((.181*side,.593,1.565),(side*.19,1,.11),.009)
# A matching enamel pin, visible over the left shoulder in a match.
pin = star("Rear enamel star", (.321, .52, 1.647), .12, lemon, .23)
normal = Vector((.316/.755**2, .512/.597**2, .196/.589**2)).normalized()
pin.rotation_euler = Vector((0, -1, 0)).rotation_difference(normal).to_euler()
for x, y, z in [(.196, .55, 1.665), (.251, .52, 1.723)]:
    orb("Tiny candy pearl", (x, y, z), (.031, .031, .031), shell, 12, 8)

# The eyes are attached to the head after loading, with an independent blink.
group("Eyes", (0, -.672, 1.491))
for sign in [-1,1]:
    x0=sign*.241
    # A continuous corneal surface matches the curvature of the visor.
    # Offsetting the pupil upwards leaves a crescent of luminous iris.
    def lens_depth(x,z):
        return -.414-.296*math.sqrt(1-(x/.626)**2-((z-1.457)/.409)**2)
    rings=[]
    eye_band=[(.105,.148,1.494,.000,None),(.104,.147,1.494,.009,navy),
              (.101,.143,1.494,.013,eye),(.089,.13,1.5,.016,eye),
              (.081,.116,1.51,.018,eye),(.078,.113,1.51,.019,navy),
              (.071,.106,1.513,.021,navy),(.069,.101,1.518,.022,gasket),
              (.047,.068,1.518,.026,gasket),(.023,.033,1.518,.028,gasket)]
    count=16 if DISTANT else 32
    for rx,rz,z0,rise,_ in eye_band:
        row=[]
        for n in range(count):
            a=n*2*PI/count
            x,z=x0+rx*math.cos(a),z0+rz*math.sin(a)
            row.append((x,lens_depth(x,z)-rise,z))
        rings.append(row)
    surface("Optical display",rings,[p[-1] for p in eye_band[1:]])
    def sparkle(name,u,z,w,h,mat,lift):
        x=x0+u
        p=(x,lens_depth(x,z)-lift,z)
        o=orb(name,p,(w,.006,h),mat,16,9)
        o.rotation_euler.z=sign*.192
        o.rotation_euler.x=-.238 if z>1.52 else .085
    sparkle("Catchlight",-.029,1.567,.033,.041,glint,.027)
    sparkle("Satellite glint",.034,1.488,.014,.017,glint,.029)
    sparkle("Limbal glint",.048,1.433,.016,.009,light,.022)
    sparkle("Iris pearl",-.006,1.404,.026,.008,eye,.023)

group("Paw", (.408, 0, .826))
# A swivelling ball and a bellows seal keep the shoulder connected at the
# extreme of the lobby wave. The cuff is sloped around the glove.
orb("Shoulder ball",(.394,0,.82),(.139,.137,.13),rubber,20,12)
turned("Rescue sleeve",(.386,.022,.855),(.166,-.112,-.232),[
    (.011,.115,None),(.039,.149,edge),(.059,.154,soda),
    (.086,.15,soda),(.095,.143,light),(.121,.135,soda),
    (.133,.135,edge),(.144,.132,gunmetal),(.155,.133,steel),
    (.162,.122,gasket),(.184,.127,rubber),(.192,.134,shell),
    (.211,.143,shell),(.218,.148,soda),(.231,.15,edge),
    (.24,.158,copper),(.255,.159,lemon),(.273,.157,lemon),
    (.282,.149,light),(.287,.136,gasket)],32)
button=Vector((.635,-.063,.746))
direction=Vector((.83,0,.555))
turned("Cuff button",button,direction,[(-.018,.049,None),(.003,.053,gunmetal),
       (.012,.048,steel),(.018,.041,edge),(.024,.036,light)],18)
orb("Glove palm",(.571,-.129,.561),(.148,.139,.147),shell,26,16)
orb("Glove thumb",(.463,-.19,.568),(.069,.082,.09),shell,20,12).rotation_euler.y=.28
for i in (-1,0,1):
    x=.591+.081*i
    finger=orb("Glove finger",(x,-.16,.477+.012*abs(i)),(.064,.094,.079),
               shell,16,10)
    finger.rotation_euler.y=-i*.14
    bead("Toe bean",(x,-.247,.485+abs(i)*.013),(.025,.014,.028),peach)
    bead("Bean sheen",(x-.005,-.26,.489+abs(i)*.013),(.008,.005,.008),shell)
orb("Paw pad",(.578,-.26,.584),(.074,.019,.052),peach,20,12)
for s in (-1,1):
    bead("Paw cushion",(.578+s*.04,-.261,.56),(.034,.015,.026),peach)
bead("Thumb cushion",(.449,-.268,.564),(.027,.01,.033),peach)
cord("Glove trim",[(.702,-.172,.605),(.713,-.121,.566),
     (.685,-.063,.508),(.592,-.035,.456)],.01,edge)

group("Blaster", (-.467, -.014, .80))
orb("Shoulder ball",(-.397,.026,.832),(.14,.139,.143),rubber)
turned("Launcher sleeve",(-.37,.04,.835),(-.179,-.13,-.114),[
    (.001,.101,None),(.046,.151,edge),(.078,.159,soda),
    (.11,.155,soda),(.124,.139,steel),(.14,.142,rubber),
    (.173,.151,soda),(.198,.153,lemon),(.227,.157,lemon),
    (.244,.15,gasket)],24)
orb("Mitten",(-.58,-.181,.661),(.158,.165,.168),shell)
for i in range(3):
    bead("Trigger fingers",(-.69,-.247,.559+.051*i),(.063,.085,.042),shell)
cord("Knuckle guard",[(-.673,-.127,.622),(-.698,-.181,.526),
     (-.676,-.302,.493),(-.643,-.394,.548),(-.629,-.41,.665)],.018,edge,4)

block("Handle", (-.605, -.245, .688), (.157, .189, .358), rubber, .04)
# Continuous turned housing, sight slots and a slotted ceramic muzzle.
def launcher_profile(name, bands, detail=36):
    return turned(name,(-.612,0,.836),(0,-1,0),bands,detail)


launcher_profile("Pressure body",[
    (.054,.134,None),(.073,.163,gunmetal),(.08,.169,steel),
    (.10,.179,lemon),(.119,.196,soda),(.138,.203,soda),
    (.157,.204,light),(.18,.20,edge),(.282,.20,soda),
    (.296,.204,soda),(.318,.20,light),(.337,.19,soda),
    (.348,.19,gasket),(.353,.204,gunmetal),(.371,.204,steel),
    (.38,.193,gunmetal),(.395,.166,copper),(.411,.161,lemon),
    (.568,.161,lemon),(.604,.156,edge),(.62,.167,gunmetal),
    (.628,.188,steel),(.637,.198,gunmetal),(.653,.2,steel),
    (.67,.179,edge),(.689,.166,soda)])
for i in range(12):
    a=i*PI/6
    x,z=-.612+math.sin(a)*.199,.836+math.cos(a)*.199
    tube("Grip flutes",(x,-.165,z),(x,-.286,z),.012,rubber,.004,10)
for i in range(6):
    a=i*PI/3
    x,z=-.612+math.sin(a)*.18,.836+math.cos(a)*.18
    rail=block("Pump rail",(x,-.499,z),(.058,.25,.03),gunmetal,.013)
    rail.rotation_euler.y=a
    strip=block("Reservoir window",(x+.015*math.sin(a),-.486,z+.015*math.cos(a)),
                (.027,.169,.012),light,.005)
    strip.rotation_euler.y=a
for h in (.43,.49,.55):
    launcher_profile("Piston ring",[(h,.157,None),(h+.004,.17,copper),
        (h+.01,.174,steel),(h+.018,.174,steel),(h+.02,.16,gunmetal)],32)
launcher_profile("Ceramic muzzle",[
    (.647,.182,None),(.663,.207,shell),(.684,.217,shell),
    (.7,.219,shell),(.706,.224,steel),(.72,.226,steel),
    (.728,.222,edge),(.742,.223,soda),(.767,.224,soda),(.778,.223,light),
    (.782,.225,gunmetal),(.792,.225,steel),(.798,.217,shell),
    (.846,.216,shell),(.861,.211,shell),(.875,.193,shell),
    (.878,.18,shell),(.867,.162,copper),(.861,.154,gasket),
    (.888,.153,gunmetal),(.908,.149,gunmetal),(.918,.145,steel),
    (.928,.144,steel),(.933,.135,gunmetal),(.927,.12,gasket),
    (.942,.118,edge),(.951,.116,soda),(.958,.106,light),
    (.962,.095,soda),(.964,.08,edge),(.96,.076,gasket),
    (.968,.061,gunmetal),(.98,.059,copper),(.986,.054,copper),
    (.99,.041,lemon),(.983,.033,gasket),(.97,.03,gasket)],48)
for i in range(6):
    a=i*PI/3
    x,z=-.612+math.sin(a)*.183,.836+math.cos(a)*.183
    fastener((x,-.878,z),(0,-1,0),.016)
    x,z=-.612+math.sin(a+.24)*.145,.836+math.cos(a+.24)*.145
    tube("Tip flute",(x,-.888,z),(x,-.912,z),.008,gasket,.002,8)
# Safety catch with an amber triangular thumb surface.
block("Sight foot",(-.612,-.307,1.035),(.102,.148,.026),gunmetal,.008)
block("Front bead",(-.612,-.303,1.056),(.052,.084,.04),lemon,.014)
tube("Trigger guard",(-.61,-.425,.565),(-.61,-.425,.705),.024,steel,.004,14)

# Grip return cap, hose coupling and enamel safety catch at the rear.
tube("Pump cap",(-.612,-.124,.836),(-.612,-.043,.836),.161,gunmetal,.012,28)
tube("Pump rim",(-.612,-.063,.836),(-.612,-.025,.836),.13,copper,.006,24)
tube("Pump button",(-.612,-.026,.836),(-.612,-.006,.836),.102,edge,.004,20)
for i in range(6):
    a=i*PI/3
    x,z=-.612+math.sin(a)*.113,.836+math.cos(a)*.113
    tube("Pump index",(x,-.026,z),(x,-.022,z),.009,shell,0,8)
tube("Intake coupler",(-.642,-.256,.562),(-.642,-.216,.562),.057,copper,.004,16)
for i in range(3):
    p=(-.63,-.298-i*.022,.579)
    b=block("Grip ring",p,(.108,.017,.037),gunmetal,.004)
for side in [-1,1]:
    x=-.612+.194*side
    tube("Quick release",(x,-.323,.835),(x+side*.032,-.323,.835),.061,gunmetal,.005,22)
    tube("Enamel catch",(x+side*.022,-.323,.835),(x+side*.045,-.323,.835),.044,lemon,.007,20)
for j in range(10):
    a=(j+.5)*PI/5
    x,z=-.612+math.sin(a)*.217,.836+math.cos(a)*.217
    tab=block("Heat port",(x,-.825,z),(.046,.042,.009),gasket,.003)
    tab.rotation_euler.y=a

if not DISTANT:
    # The two detachable nozzles are modelled off-camera at a common coupling
    # height. Their local positive Z in glTF points down the barrel. Every round,
    # gasket and metal surface shares the puppet material and occlusion pipeline.
    optics=enamel("Optic", "155377", .115, .47)
    dart=enamel("Dart", "FF5C47", .225)
    def kit_bore(material, z, radius, length, x=0, h=0, sides=22, bevel=.005, label="Barrel"):
        return tube(label,(cx+x,-z+length*.5,.85+h),(cx+x,-z-length*.5,.85+h),
                    radius,material,bevel,sides)

    def kit_block(material, x, h, z, w, height, length, bevel=.012, label="Housing"):
        return block(label,(cx+x,-z,.85+h),(w,length,height),material,bevel)

    def screw(x,h,z,r=.012):
        kit_bore(steel,z,r,.016,x,h,12,.002,"Retainer")
        kit_bore(gasket,z+.009,r*.49,.002,x,h,6,0,"Socket")

    cx=2.18
    group("Shower",(cx,0,.85))
    kit_bore(gunmetal,-.019,.19,.143,sides=32,bevel=.012)
    kit_bore(steel,.002,.202,.035,sides=32)
    kit_block(shell,0,0,.072,.806,.36,.212,.076)
    kit_block(soda,0,0,.118,.831,.31,.157,.052)
    kit_block(steel,0,0,.162,.785,.26,.095,.032)
    kit_block(gasket,0,0,.197,.753,.21,.056,.024)
    for i in range(-2,3):
        x=.147*i
        # The centre jet and four fan nozzles have deep black internal baffles.
        kit_bore(gunmetal,.224,.073,.05,x,0,18)
        kit_bore(steel,.248,.068,.029,x,0,18)
        kit_bore(copper,.263,.062,.025,x,0,16,.003)
        kit_bore(lemon,.277,.051,.014,x,0,18,.002)
        kit_bore(gasket,.286,.042,.009,x,0,16,.001)
        kit_bore(soda,.291,.031,.004,x,0,14,.001)
        kit_bore(edge,.294,.018,.005,x,0,12,.001)
        kit_block(steel,x,0,.035,.037,.379,.077,.011)
        kit_block(edge,x,.188,.071,.028,.016,.135,.004)
        if i%2==0:
            for sign in [-1,1]:
                screw(x,.117*sign,.211)
    for side in [-1,1]:
        x=.416*side
        tube("End stop",(cx+x-.015*side,-.118,.85),(cx+x+.025*side,-.118,.85),.081,gunmetal,.004,18)
        tube("Pressure plug",(cx+x,-.118,.85),(cx+x+.032*side,-.118,.85),.054,copper,.004,10)
        fastener((cx+x+.035*side,-.118,.85),(side,0,0),.023)
        kit_block(lemon,.3*side,.174,.079,.131,.041,.091,.01)
    kit_block(gunmetal,0,.184,.046,.329,.066,.118,.015)
    kit_block(lemon,0,.213,.054,.248,.032,.09,.009)
    for i in [-1,0,1]:
        kit_block(light,i*.059,.215,.1,.04,.019,.009,.004)

    cx=3.39
    group("Jet",(cx,0,.85))
    for mat,z,r,d in [
        (gunmetal,-.017,.18,.155),(soda,.028,.19,.086),(steel,.073,.173,.035),
        (gasket,.263,.097,.455),(shell,.263,.117,.361),(steel,.113,.132,.035),
        (copper,.187,.127,.049),(copper,.274,.127,.049),(copper,.361,.127,.049),
        (gunmetal,.444,.142,.078),(steel,.463,.151,.024),(soda,.523,.144,.117),
        (edge,.54,.148,.026),(steel,.594,.147,.035),(gunmetal,.626,.12,.039),
        (copper,.65,.095,.022),(gasket,.663,.069,.009),(lemon,.668,.053,.007),
        (edge,.673,.042,.006),(gasket,.677,.028,.006)]:
        kit_bore(mat,z,r,d,sides=28,bevel=min(d*.19,.009))
    for i in range(12):
        a=i*PI/6
        def fin(mat,rad,z,w,h,d,label):
            arm=kit_block(mat,rad*math.sin(a),rad*math.cos(a),z,w,h,d,.004,label)
            arm.rotation_euler.y=a
        fin(gasket,.145,.435,.031,.018,.055,"Knurling")
        fin(gunmetal,.181,.019,.041,.021,.06,"Latch")
        if i%3==1:
            fin(steel,.128,.28,.017,.021,.273,"Guide rail")
            fin(soda,.142,.28,.01,.011,.208,"Fluid line")
        if i%2==0:
            screw(.129*math.sin(a),.129*math.cos(a),.606,.009)
    # Rail-mounted optical sight. Gold dioptre ring, range drum and meniscus lenses.
    kit_block(gunmetal,0,.141,-.09,.112,.093,.318,.012)
    for z in [-.143,.036]:
        kit_block(steel,0,.201,z,.086,.14,.068,.009)
        kit_block(gasket,0,.242,z,.129,.052,.084,.013)
    for mat,z,r,d in [(gunmetal,-.054,.079,.426),(gasket,-.256,.095,.082),
                      (copper,-.201,.09,.039),(soda,-.11,.083,.119),(steel,-.026,.084,.027),
                      (copper,.092,.091,.116),(gunmetal,.152,.099,.066),(steel,.18,.098,.016),
                      (gasket,.189,.084,.011),(optics,.198,.074,.012),(optics,-.298,.069,.016)]:
        kit_bore(mat,z,r,d,h=.295,sides=26)
    for z in [.203,-.31]:
        orb("Scope glass",(cx,-z,1.145),(.067,.011,.067),optics,22,10)
    for i in range(12):
        a=i*PI/6
        tick=kit_block(shell if i else dart,.091*math.sin(a),.295+.091*math.cos(a),.121,
                       .006,.005,.036 if i%3==0 else .017,.001,"Dioptre scale")
        tick.rotation_euler.y=a
    for side in [-1,1]:
        tube("Adjuster",(cx,-.003,1.145),(cx+.117*side,-.003,1.145),.056,gunmetal,.005,20)
        tube("Adjuster trim",(cx+.11*side,-.003,1.145),(cx+.127*side,-.003,1.145),.053,copper,.002,20)
        fastener((cx+.127*side,-.003,1.145),(side,0,0),.027)
    for mat,r,z in [(steel,.056,1.229),(gasket,.06,1.247),(lemon,.052,1.259)]:
        tube("Range selector",(cx,-.002,z),(cx,-.002,z+.017),r,mat,.003,18)
    for i in [-1,0,1]:
        kit_block(light,.036*i,.103,-.09,.022,.018,.012,.004)

    # A reproducible studio view of the articulated mascot.
    def light_source(name, position, energy, size, color):
        data = bpy.data.lights.new(name, type="AREA")
        data.energy = energy
        data.shape = 'DISK'
        data.size = size
        data.color = color
        light = bpy.data.objects.new(name, data)
        scene.collection.objects.link(light)
        light.location = position
        light.rotation_euler = (Vector((0,0,1))-light.location).to_track_quat("-Z", "Y").to_euler()


    light_source("Softbox", (-3.3,-4,5.7), 345, 4.3, (1,.93,.80))
    light_source("Cool rim", (3,1,4.3), 300, 3.1, (.68,.88,1))
    cam_data = bpy.data.cameras.new("Mochi portrait")
    cam = bpy.data.objects.new("Camera", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (-2.55,-5.3,2.22)
    cam.rotation_euler=(Vector((0,0,1.12))-cam.location).to_track_quat("-Z","Y").to_euler()
    cam.data.lens = 57
    scene.camera = cam
    scene.render.filepath = "//mochi.png"
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
                area.spaces.active.shading.color_type = "MATERIAL"
                area.spaces.active.overlay.show_overlays = False
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "Mochi.blend"))


# At match distance, keep the gauge, iris and key colour breaks intact.
# The tiny trim below is subpixel. Omitting it is cheaper than collapsing
# arbitrary triangles and avoids broken bezels, hands and shoe silhouettes.
MICRO = {
    "Stainless fastener","Hex socket","Yoke trim","Signal strip","Coral stitch",
    "Ear latch","Running lamp","Rosy streak","Paw toe","Headset equaliser",
    "Crown seam","Shell parting line","Tiny candy pearl","Lamp flare",
    "Harness piping","Chest chevron","Scarf stud","Knot fold","Toe bean",
    "Lace ferrule","Lace tail","Reflector","Herringbone grip","Heel catch",
    "Ankle hinge","Grip flutes","Tip flute","Heat port","Pump index",
    "Tank hash","Mandarin pith","Etched index","Flexible rib","Copper flare nut",
    "Harness weave","Glove trim","Paw cushion","Bean sheen","Thumb cushion",
    "Iris pearl","Nose gleam","Limbal glint","Knuckle guard","Stud","Bumper inset"
}


def at_distance(obj):
    return obj.name.split(".")[0] not in MICRO


runtime = []
for name, elements in parts.items():
    if DISTANT:
        elements=[obj for obj in elements if at_distance(obj)]
        for obj in elements:
            if obj.type=="CURVE":
                obj.data.resolution_u=1 if len(obj.data.splines[0].bezier_points)>5 else 2
                obj.data.bevel_resolution=0
    bpy.ops.object.select_all(action="DESELECT")
    for obj in elements:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = elements[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    mesh = bpy.context.object
    mesh.name = name
    mesh.data.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    scene.cursor.location = origins[name]
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    runtime.append(mesh)


def bake_occlusion(objects):
    """Tint tight creases once at export. No texture lookups or SSAO on mobile."""
    world = []
    faces = []
    for obj in objects:
        offset = len(world)
        world.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        faces.extend([i + offset for i in p.vertices] for p in obj.data.polygons)
    tree = BVHTree.FromPolygons(world, faces)
    # Cosine-weighted golden spiral over the surface hemisphere.
    rays = []
    for i in range(40):
        r = math.sqrt((i + .5) / 40)
        a = i * 2.39996323
        rays.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r*r))))
    for obj in objects:
        mesh = obj.data
        colors = mesh.color_attributes.new(name="Occlusion", type="BYTE_COLOR", domain="POINT")
        mesh.color_attributes.active_color = colors
        adjacent = [[] for _ in mesh.vertices]
        for edge in mesh.edges:
            a, b = edge.vertices
            adjacent[a].append(b)
            adjacent[b].append(a)
        values = []
        for vertex in mesh.vertices:
            n = (obj.matrix_world.to_3x3() @ vertex.normal).normalized()
            orient = n.to_track_quat('Z', 'Y')
            origin = (obj.matrix_world @ vertex.co) + .0035 * n
            obscured = 0.0
            for ray in rays:
                distance = tree.ray_cast(origin, orient @ ray, .225)[3]
                if distance is not None:
                    obscured += 1 - distance / .225
            values.append(min(.83, obscured / len(rays)))
        # Avoid individual samples appearing as tiny dots on smooth enamel.
        for i, links in enumerate(adjacent):
            d = .68 * values[i] + .32 * sum(values[j] for j in links) / max(1, len(links))
            colors.data[i].color = (1 - d * .78, 1 - d * .69, 1 - d * .50, 1)


bake_occlusion(runtime)


def export(filename, items):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in items:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(ASSETS / filename), export_format="GLB",
                               use_selection=True, export_yup=True, export_texcoords=False,
                               export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                               export_animations=False, export_cameras=False, export_lights=False)
    for item in items:
        item.data.calc_loop_triangles()
        print(item.name, len(item.data.loop_triangles), "triangles")


body = [obj for obj in runtime if obj.name not in ("Shower", "Jet")]
attachments = [obj for obj in runtime if obj not in body]
assert len(body)==7
if DISTANT:
    export("mochi-distance.glb",body)
else:
    assert len(body) == 7 and len(attachments) == 2
    export("mochi.glb", body)
    for src in attachments.copy():
        bpy.ops.object.select_all(action="DESELECT")
        low = src.copy()
        low.name = src.name+"Far"
        low.data = src.data.copy()
        scene.collection.objects.link(low)
        bpy.context.view_layer.objects.active = low
        low.select_set(True)
        dec = low.modifiers.new("Small silhouette", "DECIMATE")
        dec.ratio = .139
        dec.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dec.name)
        low.data.validate(verbose=False)
        low.data.update()
        attachments.append(low)
    export("nozzles.glb", attachments)
    print("Mochi complete", len(body), "animated parts and", len(attachments), "nozzle variants")
