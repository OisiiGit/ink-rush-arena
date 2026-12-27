"""Five original outfits for Mochi. Keep the moving hands and feet independent."""
from math import pi, sin, cos
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / 'public' / 'assets'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
sets = {}


def fabric(name, hex_color, roughness=.72, metal=0.):
    def linear(s):
        f = int(s, 16) / 255
        return f/12.92 if f < .04045 else ((f+.055)/1.055)**2.4

    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = tuple(linear(hex_color[i:i+2]) for i in range(0,6,2))+(1.,)
    shader = m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = m.diffuse_color
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    return m


white = fabric('Trim','FFF6DA')
navy = fabric('Marine','172954')
blue = fabric('Denim','2A64BE')
red = fabric('Coral','F33151')
yellow = fabric('Rain','FFBF12', .35)
orange = fabric('Leather','ED680B', .43)
purple = fabric('Velour','442464')
violet = fabric('Silk','8942BE', .41)
mint = fabric('Jade','13E7CE', .21,.15)
pink = fabric('Sorbet','FC6995')
gold = fabric('Gold','FFBB3F', .26,.53)
dark = fabric('Carbon','192536', .48)
teal = fabric('Soda','1BC8AA', .31)
grey = fabric('Mesh','62778A')
parts = []


def start(name):
    global parts
    sets[name] = parts = []


def add(obj, label, mat):
    obj.name = label
    obj.data.materials.append(mat)
    for face in obj.data.polygons:
        face.use_smooth = True
    parts.append(obj)
    return obj


def oval(pos, r, mat, angle=0, label='Button'):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=9,location=pos)
    o = bpy.context.object
    o.scale = r
    o.rotation_euler[1] = angle
    return add(o,label,mat)


def piping(points, radius, mat, label='Stitch'):
    cv = bpy.data.curves.new(label,'CURVE')
    cv.dimensions='3D'
    cv.resolution_u=3
    cv.bevel_depth=radius
    cv.bevel_resolution=1
    cv.use_fill_caps=True
    path = cv.splines.new('BEZIER')
    path.bezier_points.add(len(points)-1)
    for p, xyz in zip(path.bezier_points,points):
        p.co=xyz
        p.handle_left_type=p.handle_right_type='AUTO'
    obj=bpy.data.objects.new(label,cv)
    scene.collection.objects.link(obj)
    cv.materials.append(mat)
    parts.append(obj)


def seam(label, levels, palette, pleats=0., waves=10, shift=0.):
    # Rings are elliptical. The last channels give center Y and fullness.
    v, f, m = [], [], []
    n = 60 if pleats else 36
    for j,(z,xr,yr,y,fullness) in enumerate(levels):
        for i in range(n):
            a = 2*pi*i/n
            width = 1. + pleats*fullness*cos(a*waves)
            v.append((sin(a)*xr*width, y-cos(a)*yr*width, z+shift*fullness*cos(a*waves)))
            if j:
                w = (j-1)*n
                r = i+w
                q = (i+1)%n+w
                f.append((r,q,q+n,r+n))
                m.append((j-1)%len(palette))
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata(v,[],f)
    mesh.update()
    obj = bpy.data.objects.new(label,mesh)
    scene.collection.objects.link(obj)
    add(obj,label,palette[0])
    for material in palette[1:]:
        mesh.materials.append(material)
    for idx,face in enumerate(mesh.polygons):
        face.material_index=m[idx]
    return obj


def jacket(body, trim, collar):
    seam('Jacket lining',[
        (.33,.258,.25,-.01,0),(.35,.362,.316,-.02,0),
        (.413,.427,.356,-.018,0),(.47,.444,.39,-.022,0),
        (.621,.449,.441,-.025,0),(.74,.443,.442,-.024,0),
        (.838,.462,.411,-.021,0),(.902,.507,.421,-.02,0),
        (.947,.504,.419,-.021,0),(.996,.459,.362,-.011,0),(1.02,.319,.315,0,0)
    ],[trim,trim,body,body,body,body,body,collar,collar,collar])
    # Curved livery on the rear tank is visible while running.
    for z, col, h in [(.634,trim,.064),(.692,body,.061),(.999,trim,.04)]:
        seam('Tank piping',[(z-h/2,.264,.264,.53,0),(z-h*.36,.281,.281,.53,0),
            (z+h*.36,.281,.281,.53,0),(z+h/2,.264,.264,.53,0)],[col])
    for sign in [-1,1]:
        oval((.407*sign,-.026,.798),(.137,.224,.129),body,.27*sign,'Shoulder')
        piping([(.354*sign,.198,.815),(.322*sign,.325,.693),(.317*sign,.323,.555)],.031,trim,'Strap')


def bow(y,z,mat,centre):
    for sign in [-1,1]:
        oval((sign*.108,y,z+.02),(.122,.046,.077),mat,-sign*.29,'Ribbon petal')
        piping([(0,y,z),(.073*sign,y+.005,z-.091),(.131*sign,y+.04,z-.164)],.034,mat,'Ribbon tail')
    oval((0,y-.036,z),(.065,.036,.063),centre)


def bib(mat,detail):
    for sign in [-1,1]:
        for d, col, wide in [(0,mat,.054),(.012,detail,.012)]:
            piping([(.41*sign,-.249,.928+d),(.307*sign,-.348,.854+d),
                    (.177*sign,-.45,.74+d),(0,-.492,.653+d)],wide,col,'Lapel')


start('SailorSuit')
jacket(navy,white,navy)
bib(white,blue)
bow(-.511,.715,red,gold)
for x in [-.142,.142]:
    for z in [.544,.614]:
        oval((x,-.439,z),(.029,.018,.029),gold)

start('Raincoat')
jacket(yellow,orange,yellow)
seam('Hood',[(.831,.494,.421,.006,0),(.864,.553,.462,.021,0),
    (.952,.568,.457,.01,0),(1.04,.478,.383,-.012,0)],[orange,yellow,yellow])
piping([(0,-.363,.373),(0,-.459,.56),(0,-.477,.72),(0,-.438,.914)],.018,navy,'Zipper')
for side in [-1,1]:
    x=side*.121
    piping([(x,-.442,.911),(x*.92,-.48,.781),(x*1.25,-.456,.661)],.012,white,'Hood string')
    oval((x*1.25,-.456,.652),(.024,.028,.036),navy)
    piping([(.269*side,-.333,.538),(.21*side,-.389,.493),(.172*side,-.392,.446)],.021,orange,'Pocket')
oval((0,-.498,.757),(.035,.021,.049),gold)

start('Starlight')
jacket(purple,gold,violet)
seam('Cape',[(.361,.549,.469,.093,1),(.389,.57,.49,.09,1),
    (.413,.556,.477,.091,.94),(.631,.492,.429,.057,.6),
    (.811,.475,.403,.03,.23),(.918,.485,.402,.019,0)],
    [gold,gold,purple,purple,violet],.078,9,.025)
bib(violet,gold)
oval((0,-.523,.704),(.109,.054,.127),gold)
oval((0,-.561,.713),(.078,.042,.096),mint)
for j in range(2):
    for sign in [-1,1]:
        oval((.263*sign,-.385,.577-j*.093),(.026,.018,.024),gold)
piping([(-.217,-.42,.563),(0,-.478,.498),(.218,-.42,.563)],.012,gold,'Chain')

start('Racing')
jacket(dark,teal,dark)
for sign in [-1,1]:
    for z, color in [(.673,white),(.735,teal)]:
        piping([(.434*sign,-.133,z+.094),(.329*sign,-.34,z+.064),(.18*sign,-.44,z),(.017*sign,-.474,z-.063)],.032,color,'Rally stripe')
    oval((.443*sign,-.009,.825),(.146,.233,.108),red,.32*sign,'Race pad')
    for j in range(3):
        oval((sign*(.22+.018*j),-.362,.444+j*.031),(.044,.017,.013),grey)
piping([(0,-.35,.356),(0,-.453,.532),(0,-.48,.733),(0,-.47,.903)],.019,red,'Zip')

start('Strawberry')
jacket(pink,white,red)
seam('Pleated skirt',[(.334,.475,.392,.012,1),(.359,.538,.461,.009,1),
    (.413,.513,.438,0,.89),(.523,.435,.392,-.017,.45),(.551,.423,.396,-.024,0)],
    [white,white,pink,red],.085,12,.018)
for sign in [-1,1]:
    oval((.164*sign,-.429,.841),(.182,.048,.081),white,-sign*.36,'Collar')
bow(-.495,.777,red,white)
for i in range(3):
    oval((0,-.47,.637-.052*i),(.021,.019,.021),white)

# Save editable garment collections side by side in the Blender project.
for i,(name,items) in enumerate(sets.items()):
    collection=bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    for obj in items:
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        collection.objects.link(obj)
        obj.location.x+=(i-2)*1.51
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'MochiOutfits.blend'))
finished=[]
for i,(name,items) in enumerate(sets.items()):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in items:
        obj.location.x-=(i-2)*1.51
        obj.select_set(True)
    bpy.context.view_layer.objects.active=items[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    part=bpy.context.object
    part.name=name
    part.data.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    finished.append(part)
bpy.ops.object.select_all(action='DESELECT')
for obj in finished:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ASSETS/'outfits.glb'),export_format='GLB',
    use_selection=True,export_yup=True,export_texcoords=False,export_animations=False,
    export_cameras=False,export_lights=False)
print('Outfits:',len(finished))
