"""Make five wearable miniatures for Mochi. Units are metres. Front is -Y.
Run from Blender with --background --factory-startup --python build_hats.py.
The .blend is a display of the separate parts. GLB origins line up with the helmet.
"""

from pathlib import Path
from math import cos, pi, sin
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT.parent / "public" / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("Ocean light")
scene.world.color = (.55, .68, .92)
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.render.resolution_x, scene.render.resolution_y = 1240, 690
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.filepath = "//hats.png"
scene.view_settings.view_transform = "Standard"
items = {}
materials = {}


def paint(name, rgb, rough=.31, metallic=.0):
    material = bpy.data.materials.new(name)
    def channel(start):
        v = int(rgb[start:start+2], 16) / 255.
        return v / 12.92 if v < .04045 else ((v+.055)/1.055)**2.4
    rgba = tuple(channel(i) for i in (0, 2, 4)) + (1.,)
    material.diffuse_color = rgba
    material.use_nodes = True
    node = material.node_tree.nodes["Principled BSDF"]
    node.inputs["Base Color"].default_value = rgba
    node.inputs["Metallic"].default_value = metallic
    node.inputs["Roughness"].default_value = rough
    materials[name] = material
    return material


gold = paint("Citrus gold", "FFB51E", .29, .09)
yellow = paint("Pudding", "FFE45C", .38)
white = paint("Vanilla", "FFFAE6")
coral = paint("Strawberry", "FF4662")
pink = paint("Raspberry", "DC2956")
leaf = paint("Matcha", "82E454")
lime = paint("Lime", "BFF65E")
green = paint("Garden", "15966B")
navy = paint("Sailor", "24538B")
ink = paint("Licorice", "202040")
blue = paint("Glacier", "5CE9FF", .22)
orange = paint("Tangerine", "FF8822")


def start(name, display):
    global group, offset, layer
    group = []
    offset = Vector(display)
    items[name] = (group, offset)
    layer = bpy.data.collections.new(name)
    scene.collection.children.link(layer)


def finish(ob, label, mat, bevel=0, smooth=True):
    for old in list(ob.users_collection):
        old.objects.unlink(ob)
    layer.objects.link(ob)
    ob.name = label
    ob.data.materials.append(mat)
    for face in ob.data.polygons:
        face.use_smooth = smooth
    if bevel:
        beveler = ob.modifiers.new("Soft enamel edge", "BEVEL")
        beveler.width = bevel
        beveler.segments = 3
        beveler.harden_normals = True
        ob.modifiers.new("Even lighting", "WEIGHTED_NORMAL").keep_sharp = True
    group.append(ob)
    return ob


def ball(label, pos, radii, mat, angle=0, detail=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=detail, ring_count=max(6, detail//2+1),
                                        location=offset+Vector(pos))
    ob = bpy.context.object
    ob.scale = radii
    ob.rotation_euler.y = angle
    return finish(ob, label, mat)


def rod(label, start, end, radius, mat, edge=.004, count=16):
    a, b = Vector(start), Vector(end)
    bpy.ops.mesh.primitive_cylinder_add(vertices=count, radius=radius, depth=(b-a).length,
                                       location=offset+(a+b)*.5)
    ob = bpy.context.object
    ob.rotation_euler = (b-a).to_track_quat("Z", "Y").to_euler()
    ob = finish(ob, label, mat, min(radius*.3, edge, (b-a).length*.42))
    for polygon in ob.data.polygons[-2:]:
        polygon.use_smooth = False
    return ob


def disc(label, radius, bottom, top, mat, edge=.008):
    return rod(label, (0,0,bottom), (0,0,top), radius, mat, edge, 32)


def ring(label, radius, width, z, mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=width,
                                     major_segments=32, minor_segments=8,
                                     location=offset+Vector((0,0,z)))
    return finish(bpy.context.object, label, mat)


# A pea-green sprout growing out of a little vanilla soda cap.
start("Sprout", (-.96,0,.32))
disc("Rim", .133, -.029, .045, gold)
disc("Cap", .131, .023, .073, white, .012)
rod("Stem", (0,0,.039), (0,.015,.224), .028, green)
for side in [-1,1]:
    z = .242 if side<0 else .262
    ball("Leaf", (side*.155,.012,z), (.214,.093,.084), leaf if side<0 else lime,
         -side*.48,20)
    rod("Leaf vein", (0,-.061,.172), (side*.194,-.076,z+.015), .010, green)
    ball("Glint", (side*.203,-.062,z+.046), (.063,.012,.014), white,-side*.38,12)

# Gathered bow. Both faces carry the central pearl so it reads from behind.
start("Ribbon", (0,0,.32))
ball("Ribbon band", (0,.039,.006), (.226,.102,.048), pink)
for side in [-1,1]:
    ball("Loop", (side*.166,.01,.154), (.175,.092,.14), coral, -side*.52, 22)
    ball("Fold", (side*.184,-.068,.135), (.108,.018,.037), pink, -side*.25)
    ball("Fold", (side*.184,.088,.135), (.108,.018,.037), pink, -side*.25)
    ball("Fleck", (side*.237,-.067,.222), (.041,.013,.017), white, -side*.33, 12)
    ball("Tail", (side*.128,.128,.041), (.155,.05,.069), pink, side*.52)
ball("Knot", (0,.005,.139), (.103,.108,.111), pink)
for s in [-1,1]:
    ball("Gold trim", (0,s*.096,.14), (.078,.033,.08), gold)
    ball("Pearl", (0,s*.118,.14), (.054,.027,.055), white)

# A little five-jewel parade crown, with a closed, softly bevelled wall.
start("Crown", (.96,0,.32))
disc("Velvet", .18, -.031, .108, pink)
ring("Base", .186, .027, .04, gold)
ring("Braid", .188, .014, .084, yellow)
points = []
faces = []
n = 12
for i in range(n):
    angle = 2*pi*i/n-pi/2
    h = .292 if not i%2 else .151
    r = .26 if not i%2 else .218
    for d, z in [(.194,.031), (r,h), (r-.031,h), (.164,.031)]:
        points.append((cos(angle)*d,sin(angle)*d,z))
    if not i%2:
        ball("Tip", (r*cos(angle),r*sin(angle),h), (.043,)*3, yellow, detail=12)
        ball("Jewel", (.217*cos(angle),.217*sin(angle),.144), (.046,)*3,
             blue if i%6==0 else coral, detail=12)
    for k in range(4):
        j = (i+1)%n
        faces.append((4*i+k,4*j+k,4*j+(k+1)%4,4*i+(k+1)%4))
mesh = bpy.data.meshes.new("Folded crown")
mesh.from_pydata(points, [], faces)
mesh.update()
ob = bpy.data.objects.new("Crown", mesh)
ob.location = offset
finish(ob,"Points",gold,.007,False)

# Soft naval cap with rounded brim, a tiny anchor and two fluttering tails.
start("Sailor", (-.49,0,-.39))
disc("Hat band", .229,-.026,.118, navy)
disc("Braid", .233,.045,.07, gold)
for side in [-1,1]:
    tail = ball("Sailor ribbon", (side*.088,.244,.045), (.05,.149,.022), navy)
    tail.rotation_euler.z = -side*.42
    tail.rotation_euler.x = -.24
ball("Brim", (0,-.164,.055), (.243,.174,.036), navy)
ball("Cap", (0,.007,.163), (.322,.301,.137), white, detail=28)
ball("Button", (0,.012,.285), (.059,.059,.037), gold)
for side in [-1,1]:
    rod("Roundel", (0,side*.281,.158), (0,side*.312,.158), .096, navy)
    rod("Ring", (0,side*.31,.199), (0,side*.325,.199), .021, gold)
    rod("Anchor", (0,side*.32,.187), (0,side*.32,.099), .011, gold)
    rod("Stock", (-.046,side*.32,.166), (.046,side*.32,.166), .01, gold)
    for direction in [-1,1]:
        rod("Fluke", (0,side*.32,.099), (direction*.055,side*.32,.125), .012, gold)

# A tiny sleepy passenger with tangerine feet and a single feather.
start("Pipi", (.49,0,-.39))
ball("Baby chick", (0,0,.175), (.234,.196,.207), yellow, detail=26)
ball("Tummy", (0,-.139,.118), (.127,.069,.099), white)
ball("Beak", (0,-.198,.181), (.058,.06,.032), orange, detail=18)
ball("Tail", (0,.188,.147), (.084,.096,.078), gold, .31)
ball("Feather", (.016,.009,.375), (.034,.04,.073), gold, .42)
ball("Feather", (-.034,.011,.368), (.031,.03,.058), gold, -.44)
for s in [-1,1]:
    ball("Eye", (s*.092,-.18,.227), (.02,.017,.03), ink)
    ball("Cheek", (s*.135,-.158,.179), (.03,.011,.014), coral, detail=12)
    ball("Wing", (s*.215,.016,.154), (.074,.111,.094), gold, -s*.44)
    ball("Foot", (s*.102,-.072,.021), (.069,.081,.03), orange)


def point_at(obj):
    obj.rotation_euler = (-obj.location).to_track_quat("-Z","Y").to_euler()


for i, pos in enumerate([(-2,-2,3),(3,1,2.3)]):
    light = bpy.data.lights.new("Softbox", type="AREA")
    light.energy = 128 if not i else 88
    light.shape = "DISK"
    light.size = 3
    lamp = bpy.data.objects.new("Softbox", light)
    scene.collection.objects.link(lamp)
    lamp.location = pos
    point_at(lamp)
camera = bpy.data.objects.new("Wardrobe", bpy.data.cameras.new("Wardrobe"))
scene.collection.objects.link(camera)
camera.location = (0,-5,1)
camera.data.type = "ORTHO"
camera.data.ortho_scale = 3.04
point_at(camera)
scene.camera = camera
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=="VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.shading.color_type = "MATERIAL"
            area.spaces.active.overlay.show_overlays = False
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "MochiHats.blend"))

wearables = []
for name,(pieces, origin) in items.items():
    bpy.ops.object.select_all(action="DESELECT")
    for obj in pieces:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = obj.data.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    obj.location = (0,0,0)
    wearables.append(obj)
bpy.ops.object.select_all(action="DESELECT")
for obj in wearables:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ASSETS / "hats.glb"), export_format="GLB",
                           use_selection=True, export_yup=True, export_texcoords=False,
                           export_animations=False, export_cameras=False, export_lights=False)
print("Built wearable models", [ob.name for ob in wearables])
