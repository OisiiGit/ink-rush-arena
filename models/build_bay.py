"""Aster Sound. An original 360-degree city, built entirely from geometry.
Blender 5.3+ in background mode. Use -- preview day or -- final all after this file.
The equirectangular radiance maps light the mascots, metal, water and wet ink.
No photo backdrop, city dataset, or map service is used.
"""
from pathlib import Path
from math import sin, cos, tan, pi, exp, sqrt, atan2, radians, floor
from random import Random
from time import perf_counter
import traceback
import sys
import bpy
from mathutils import Vector

BASE = Path(__file__).resolve().parent.parent
OUT = BASE / '.sites-runtime' / 'aster'
OUT.mkdir(parents=True, exist_ok=True)
argv = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
final = 'final' in argv
clock = perf_counter()
logfile = OUT / ('production.log' if final else 'preview.log')
logfile.write_text('', encoding='utf8')


def log(*args):
    with logfile.open('a', encoding='utf8') as f:
        f.write(f'{perf_counter()-clock:7.1f}s ' + ' '.join(str(a) for a in args)+'\n')


tau = pi*2
R = Random(84723)
choice, rng, pick = R.choice, R.uniform, R.randint
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.render.threads_mode = 'FIXED'
scene.render.threads = 8
scene.cycles.device = 'CPU'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.refresh_devices()
    devices = [d for d in prefs.devices if d.type == 'OPTIX']
    if devices:
        fast = next((d for d in devices if '3090' in d.name), devices[0])
        for d in prefs.devices:
            d.use = d == fast
        scene.cycles.device = 'GPU'
        log('Using',fast.name)
except Exception:
    log('CPU renderer')
scene.cycles.samples = 36 if final else 8
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.cycles.denoising_use_gpu = False
scene.cycles.adaptive_threshold = .025 if final else .072
scene.cycles.adaptive_min_samples = 6 if final else 3
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 2
scene.cycles.volume_bounces = 0
scene.cycles.transparent_max_bounces = 3
scene.cycles.sample_clamp_indirect = 5
scene.render.film_transparent = False
scene.render.resolution_percentage = 100
scene.render.resolution_x = 8192 if final else 3000
scene.render.resolution_y = scene.render.resolution_x//2
scene.render.image_settings.file_format = 'HDR' if final else 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.use_persistent_data = False
scene.view_settings.view_transform = 'Raw' if final else 'AgX'
scene.world = bpy.data.worlds.new('Aster sky')
scene.world.use_nodes = True
camera_data = bpy.data.cameras.new('Inlet panorama')
camera_data.type = 'PANO'
camera_data.panorama_type = 'EQUIRECTANGULAR'
camera_data.clip_start = .10
camera_data.clip_end = 30000
camera = bpy.data.objects.new('Inlet panorama',camera_data)
camera.location = (0,0,2.17)
camera.rotation_euler[0] = pi/2
scene.collection.objects.link(camera)
scene.camera = camera


def srgb(h):
    v = [int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4 for x in v)


def tint(h, gain=1):
    return tuple(x * gain for x in srgb(h))+(1,)


class Graph:
    def __init__(self,tree):
        self.tree = tree
        self.nodes = tree.nodes
        self.nodes.clear()

    def node(self,kind):
        n = self.nodes.new('ShaderNode'+kind)
        i = len(self.nodes)
        n.location = (-1300+205*(i%11),500-490*(i//11))
        return n

    def put(self,slot,v):
        if isinstance(v,bpy.types.NodeSocket):
            self.tree.links.new(v,slot)
        else:
            slot.default_value = v

    def math(self,op,a,b=0,limit=False):
        n=self.node('Math')
        n.operation=op
        self.put(n.inputs[0],a)
        self.put(n.inputs[1],b)
        n.use_clamp=limit
        return n.outputs[0]

    def vec(self,op,a,b):
        n=self.node('VectorMath')
        n.operation=op
        self.put(n.inputs[0],a)
        self.put(n.inputs['Scale' if op=='SCALE' else 1],b)
        return n.outputs['Value' if op=='DOT_PRODUCT' else 'Vector']

    def mix(self,a,b,v):
        n=self.node('MixRGB')
        n.blend_type='MIX'
        for i,k in enumerate([v,a,b]):
            self.put(n.inputs[i],k)
        return n.outputs[0]

    def noise(self,v,scale,detail,rough=.57):
        n=self.node('TexNoise')
        self.put(n.inputs['Vector'],v)
        n.inputs['Scale'].default_value=scale
        n.inputs['Detail'].default_value=detail
        n.inputs['Roughness'].default_value=rough
        return n.outputs['Fac']


def sunlight(name):
    data=bpy.data.lights.new(name,'SUN')
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    data.angle=.024
    return obj


sun=sunlight('Pier sun')
blue=sunlight('Sky bounce')
lights=[]
haze_nodes=[]
haze_color=[tint('B5DCFA',1.07),tint('F0A882',.85),tint('586B9A',.48)]


def atmosphere(index):
    g=Graph(scene.world.node_tree)
    world=g.node('OutputWorld')
    sky=g.node('Background')
    g.put(world.inputs[0],sky.outputs[0])
    heading=([.735,.666,.6][index]-.5)*tau
    altitude=[.805,.091,.54][index]
    sun_vec=(sin(heading)*cos(altitude),cos(heading)*cos(altitude),sin(altitude))
    sun.rotation_euler=(-Vector(sun_vec)).to_track_quat('-Z','Y').to_euler()
    sun.data.color=srgb(['FFF5DF','FFAF64','8CB4FF'][index])
    sun.data.energy=[4.4,3.0,.46][index]
    blue.rotation_euler=Vector((.35,.64,-.46)).to_track_quat('-Z','Y').to_euler()
    blue.data.energy=[.28,.19,.09][index]
    blue.data.color=srgb(['B2CFFF','BCC2FE','C18DFA'][index])
    coord=g.node('TexCoord').outputs['Generated']
    separate=g.node('SeparateXYZ')
    g.put(separate.inputs[0],coord)
    y=separate.outputs['Z']
    high=g.math('MAXIMUM',y,0)
    zenith=[tint('3585D4',1.23),tint('46689B',.74),tint('0A1344',.38)][index]
    mid=[tint('8AC5FE',1.09),tint('BA82A0',.92),tint('3B4FAD',.51)][index]
    horizon=[tint('E6F5FF',1.31),tint('FFD690',1.83),tint('6B82B0',.48)][index]
    low=g.math('POWER',g.math('MULTIPLY',high,3.0,True),.66)
    skycolor=g.mix(horizon,mid,low)
    skycolor=g.mix(skycolor,zenith,g.math('POWER',high,.61))
    # Persistent cirrus and a broken maritime cloud bank. Project noise on
    # several cloud heights so the flecks diminish towards the horizon.
    path=g.math('DIVIDE',1,g.math('ADD',high,.071))
    project=g.vec('SCALE',coord,path)
    project=g.vec('ADD',project,(3.1+index*9.3,-.29,1.4))
    cirrus=g.noise(g.vec('MULTIPLY',project,(.67,2.55,.7)),2.57,7,.53)
    veil=g.math('MULTIPLY',g.math('SUBTRACT',cirrus,.509),3.7,True)
    skycolor=g.mix(skycolor,[tint('FFF7EF'),tint('FF9856',1.45),tint('7C5AB9',.21)][index],
                   g.math('MULTIPLY',veil,[.44,.66,.2][index]))
    bank=g.noise(project,1.17,8.7,.575)
    billow=g.noise(project,3.34,6.4,.56)
    cover=g.math('ADD',bank,g.math('MULTIPLY',billow,.25))
    contour=g.math('MULTIPLY',g.math('SUBTRACT',cover,[.618,.609,.663][index]),16.2,True)
    side=g.noise(g.vec('ADD',project,(sun_vec[0]*.041,sun_vec[1]*.041,.064)),1.17,7,.58)
    edge=g.math('MULTIPLY',g.math('SUBTRACT',bank,side),5.8)
    edge=g.math('ADD',edge,.63,True)
    cloud=g.mix([tint('9AADC7',.92),tint('704972'),tint('242D58',.41)][index],
                [tint('FFFFFF',1.84),tint('FF9343',1.92),tint('6960A0',.24)][index],edge)
    haze=g.math('MULTIPLY',high,12,True)
    skycolor=g.mix(skycolor,cloud,g.math('MULTIPLY',contour,haze))
    dot=g.math('MAXIMUM',g.vec('DOT_PRODUCT',coord,sun_vec),0)
    for power,gain in [(12,[.31,1.22,.035]),(96,[1.7,2.35,.075]),(1800,[6.,5.5,.15]),(46000,[19,19,3])]:
        factor=g.math('POWER',dot,power)
        halo=g.vec('SCALE',srgb(['FFF7E3','FFBF68','AAECFF'][index]),g.math('MULTIPLY',factor,gain[index]))
        skycolor=g.vec('ADD',skycolor,halo)
    if index==2:
        cells=g.node('TexVoronoi')
        g.put(cells.inputs[0],coord)
        cells.inputs['Scale'].default_value=126
        stars=g.math('MULTIPLY',g.math('SUBTRACT',.076,cells.outputs['Distance']),54,True)
        stars=g.math('MULTIPLY',stars,g.math('MULTIPLY',y,3,True))
        skycolor=g.vec('ADD',skycolor,g.vec('SCALE',(.96,1.3,2.6),stars))
    g.put(sky.inputs[0],skycolor)
    sky.inputs['Strength'].default_value=1
    for shader,values in lights:
        shader.inputs['Emission Strength'].default_value=values[index]
    for shader in haze_nodes:
        shader.inputs['Color'].default_value=haze_color[index]


materials=[]


def material(name,color,rough=.66,metal=0,glow=None,glowcolor=None,weather=0):
    m=bpy.data.materials.new(name)
    m.diffuse_color=tint(color)
    m.use_nodes=True
    g=Graph(m.node_tree)
    output=g.node('OutputMaterial')
    shader=g.node('BsdfPrincipled')
    shader.inputs['Base Color'].default_value=tint(color)
    shader.inputs['Roughness'].default_value=rough
    shader.inputs['Metallic'].default_value=metal
    if glow:
        shader.inputs['Emission Color'].default_value=tint(glowcolor or color)
        shader.inputs['Emission Strength'].default_value=glow[0]
        lights.append((shader,glow))
    if weather:
        p=g.node('NewGeometry').outputs['Position']
        grain=g.noise(p,weather,5,.62)
        k=g.math('ADD',g.math('MULTIPLY',grain,1.5),.214)
        g.put(shader.inputs['Base Color'],g.vec('SCALE',srgb(color),k))
    # Aerial perspective, also present in glazing and specular reflections.
    aerial=g.node('Emission')
    haze_nodes.append(aerial)
    mix=g.node('MixShader')
    d=g.node('CameraData').outputs['View Distance']
    factor=g.math('SUBTRACT',1,g.math('EXPONENT',g.math('MULTIPLY',d,-.00047)))
    g.put(mix.inputs[0],factor)
    g.put(mix.inputs[1],shader.outputs[0])
    g.put(mix.inputs[2],aerial.outputs[0])
    g.put(output.inputs[0],mix.outputs[0])
    materials.append(m)
    return len(materials)-1


ivory=material('Enamel ivory','F4F1E7',.4,.14)
sand=material('Pale quartz','DAD7CA',.81,weather=.4)
iron=material('Gunmetal edges','364451',.35,.54)
chrome=material('Anodised silver','ACBFCB',.31,.69)
navy=material('Shipyard blue','1B4462',.49,.12)
red=material('Vermilion','D94431',.47,.1)
ochre=material('Citrus','F6AD33',.48,.12)
teal=material('Seafoam','30A399',.36,.19)
pier=material('Blockwork','776F68',weather=.55)
basalt=material('Basalt','5B5862',weather=.24)
roof=material('Clay tiles','BB593E',weather=.73)
asphalt=material('Paving','3F4A52',weather=.77)
pine=material('Evergreen','244F44',weather=.46)
oak=material('Laurel','468049',weather=.63)
lime=material('Sunlit leaves','7FA652',weather=.45)
rose=material('Bougainvillea','D84776',weather=.9)
turq=material('Cyan trace','42D7E0',.26,.4,(.11,1.9,4.7))
lemon=material('Golden light','FFE698',.25,.33,(.06,1.7,4.8))
magenta=material('Raspberry light','F9579D',.23,.27,(.1,1.5,4.8))
blue_line=material('Ultramarine light','6C77FE',.23,.29,(.14,1.9,5.7))
signal=material('Beacon','FB2814',.32,.17,(.32,2.3,6.2))
warm=material('Bulb','FFE9CC',.26,.12,(.17,2.97,7.5))
glass=[material('Glass '+str(i),color,r,.59) for i,(color,r) in enumerate([
    ('26516A',.16),('395975',.13),('2F485F',.25),('415971',.18),('29727D',.18),('37474F',.22),('6DA5C2',.19),('326583',.16)])]
lit=[material('Room '+str(i),choice(['304F61','3F566A','497383']),.21,.48,(.012,level*.35,level),color)
     for i,(color,level) in enumerate([('FFE0A5',2.15),('FFAF5C',1.47),('FFD7A8',.86),('FCF2D2',1.22),
                                      ('CAE2FF',1.72),('B0D5FF',.84),('81CBFF',.79),('FFE4BD',3.09)])]
facades=[material('Plaster '+str(i),color,weather=.32)
         for i,color in enumerate(['D7D1C1','C18F6C','9CAAB1','EEE4DB','B4917A','A7B7B0','626A73','E5BC70','A4684E'])]
light_strips=[turq,lemon,magenta,blue_line]


class PierBuilder:
    """Local X is the facade, +Y runs away from the basin, +Z is up."""
    def __init__(self):
        self.verts=[]
        self.faces=[]
        self.slots=[]
        self.num_faces=0
        self.place(0,0)

    def place(self,heading,distance,offset=0,turn=0):
        self.x=sin(heading)*distance+cos(heading)*offset
        self.y=cos(heading)*distance-sin(heading)*offset
        self.c=cos(heading+turn)
        self.s=sin(heading+turn)

    def vertex(self,x,y,z):
        self.verts.append((self.x+x*self.c+y*self.s,self.y+y*self.c-x*self.s,z))

    def face(self,indices,m):
        self.faces.append(indices)
        self.slots.append(m)

    def poly(self,m,pts):
        base=len(self.verts)
        for p in pts:
            self.vertex(*p)
        self.face(tuple(range(base,base+len(pts))),m)

    def box(self,m,x,y,z,w,d,h):
        x0=x-w*.5
        x1=x+w*.5
        y0=y-d*.5
        y1=y+d*.5
        z0=z-h*.5
        z1=z+h*.5
        k=len(self.verts)
        for t in (z0,z1):
            self.vertex(x0,y0,t)
            self.vertex(x1,y0,t)
            self.vertex(x1,y1,t)
            self.vertex(x0,y1,t)
        for a,b,c,e in ((0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)):
            self.face((k+a,k+b,k+c,k+e),m)

    def span(self,m,a,b,r,n=6,end=None):
        p=Vector(a)
        q=Vector(b)
        diff=q-p
        if diff.length<.0001:
            return
        axis=diff.normalized()
        u=axis.orthogonal().normalized()
        v=axis.cross(u)
        base=len(self.verts)
        for pt,radius in [(p,r),(q,r if end is None else end)]:
            for i in range(n):
                t=i*tau/n
                self.vertex(*(pt+(u*cos(t)+v*sin(t))*radius))
        for i in range(n):
            j=(i+1)%n
            self.face((base+i,base+j,base+n+j,base+n+i),m)
        self.face(tuple(base+i for i in range(n-1,-1,-1)),m)
        self.face(tuple(base+i+n for i in range(n)),m)

    def cylinder(self,m,x,y,z,r,h,n=16,end=None):
        self.span(m,(x,y,z-h*.5),(x,y,z+h*.5),r,n,end)

    def bush(self,m,x,y,z,w,d,h,n=7,rows=4):
        base=len(self.verts)
        for j in range(rows+1):
            latitude=(j/rows-.5)*3.124
            for i in range(n):
                a=i*tau/n+j*.31
                r=rng(.77,1.12)*cos(latitude)
                self.vertex(x+sin(a)*r*w,y+cos(a)*r*d,z+sin(latitude)*h)
        for j in range(rows):
            for i in range(n):
                a=base+j*n+i
                b=base+j*n+(i+1)%n
                self.face((b,a,a+n,b+n),m)

    def flush(self,name):
        if not self.verts:
            return
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts,[],self.faces)
        selected=sorted(set(self.slots))
        for i in selected:
            mesh.materials.append(materials[i])
        ids={m:i for i,m in enumerate(selected)}
        mesh.polygons.foreach_set('material_index',[ids[j] for j in self.slots])
        mesh.update()
        obj=bpy.data.objects.new(name,mesh)
        scene.collection.objects.link(obj)
        self.num_faces+=len(self.faces)
        self.verts.clear()
        self.faces.clear()
        self.slots.clear()
        return obj


b=PierBuilder()
box=b.box
span=b.span
cyl=b.cylinder
poly=b.poly
bush=b.bush


def weather_tower(x,y,z,n=7):
    h=rng(3.8,n+7)
    cyl(chrome,x,y,z+h*.5,.31,h,8,.11)
    cyl(signal,x,y,z+h,.28,.54,8)
    box(iron,x+.18,y,z+h*.64,.65,1,.49)


def plant(x,y,z,s=1):
    h=rng(3.6,6.7)*s
    span(pier,(x,y,z),(x+.27*s,y,z+h),.23*s,5,.15*s)
    colors=choice([(pine,oak),(oak,lime),(pine,pine)])
    bush(colors[0],x,y,z+h*.81,2.5*s,2.4*s,1.92*s,6,3)
    for i in range(3):
        a=i*tau/3
        bush(colors[1],x+cos(a)*1.12*s,y+sin(a)*1.12*s,z+h,1.57*s,1.48*s,1.64*s,5,3)


def palm(x,y,z,s=1):
    h=rng(6.5,10.8)*s
    dx=rng(-.86,.86)*s
    span(pier,(x,y,z),(x+dx,y,z+h),.29*s,7,.165*s)
    for i in range(11):
        a=i*tau/11
        reach=rng(1.79,3.38)*s
        p=(x+dx,y,z+h)
        q=(x+dx+reach*cos(a)*.55,y+reach*sin(a)*.55,z+h+rng(.43,1.32)*s)
        r=(x+dx+reach*cos(a),y+reach*sin(a),q[2]-rng(.67,1.92)*s)
        for j in [-1,1]:
            k=(q[0]+j*.42*s*sin(a),q[1]-j*.42*s*cos(a),q[2]-.26*s)
            poly(choice([pine,lime,oak]),[p,k,q])
            poly(choice([pine,pine,oak]),[q,k,r])


def glass_floors(x,y,z,w,d,n,clad,accent,kind=0,depth=3.63):
    body=choice(glass)
    box(iron,x,y,z+n*depth/2,w-.09,d-.10,n*depth)
    # The plinth is constructed from solid ribbons, with one pane per lease.
    for level in range(n):
        base=z+level*depth
        box(clad,x,y,base+.26,w+.26,d+.26,.51)
        if level==n-1 or kind==2 and level%8==0:
            box(accent,x,y,base+.08,w+.4,d+.4,.19)
        if kind==1 and level%5==0:
            box(clad,x,y,base+2,w+.55,d+.55,1.2)
            continue
        for side in [0,-1,1]:
            width=w if side==0 else d
            count=max(3,round(width/(2.6 if kind==0 else 3.64)))
            unit=width/count
            for i in range(count):
                offset=(i+.50)*unit-width/2
                mat=choice(lit) if R.random()<(.19 if kind==0 else .34) else choice(glass) if R.random()<.20 else body
                shade=rng(.37,.92) if R.random()<.15 else .1
                q1=offset-unit*.46
                q2=offset+unit*.46
                h0=base+.61
                h1=base+depth-shade
                if side==0:
                    def pt(a,t):
                        return x+a,y-d*.5,t
                else:
                    def pt(a,t):
                        return x+w*side*.5,y+side*a,t
                poly(mat,[pt(q1,h0),pt(q2,h0),pt(q2,h1),pt(q1,h1)])
        if level%3==0 and kind==2:
            box(ivory,x,y-d*.5-.72,base,w+.81,1.82,.34)
            box(chrome,x,y-d*.5-1.55,base+.92,w+.69,.08,.11)
            for i in range(5):
                box(chrome,x+w*(i-2)*.238,y-d*.5-1.55,base+.46,.09,.13,.92)
    for side in (-1,1):
        box(clad,x+side*(w/2-.2),y-d*.5-.14,z+n*depth/2,.45,.41,n*depth)
    if kind==1 or n>=22:
        for i in range(6):
            box(chrome if i%3 else accent,x+w*(i/5-.5),y-d*.5-.26,z+n*depth/2,.254,.55,n*depth)
    return z+n*depth


def block(z,w,d,n,kind=0):
    material_id=choice(facades)
    strip=choice(light_strips)
    h=glass_floors(0,0,z,w,d,n,material_id,strip,kind)
    box(sand,0,0,h+.5,w+.58,d+.68,.99)
    box(asphalt,0,0,h+1,w-.4,d-.5,.15)
    if kind==1 or n>19:
        w*=.73
        d*=.69
        h=glass_floors(0,0,h+.69,w,d,pick(2,6),material_id,strip)
        box(material_id,0,0,h+.3,w+.9,d+.9,.64)
        box(strip,0,0,h+.67,w+.55,d+.55,.24)
    for i in range(pick(2,5)):
        x,y=rng(-w*.29,w*.29),rng(-d*.32,d*.32)
        box(choice([iron,chrome,pier]),x,y,h+1.39,rng(2,5),rng(2,4),rng(.8,2.67))
    if R.random()<.52:
        weather_tower(w*.21,d*.17,h+1,12)


def arc_tower(z,r,n,twist=.01,drift=0):
    walls=choice([ivory,sand,chrome,teal])
    glow=choice(light_strips)
    body=choice(glass)
    sides=max(16,round(tau*r/3.5))
    step=3.77
    def point(i,j,k,dz=0,off=0):
        t=i*tau/sides+j*twist
        rx=r*(1+.12*sin(j/n*pi*1.5))-.19*j/n+off
        return (rx*k*cos(t)+drift*j/n,rx*.74*k*sin(t),z+j*step+dz)
    for j in range(n):
        for i in range(sides):
            m=body if R.random()>.29 else choice(lit)
            poly(m,[point(i,j,1),point(i+1,j,1),point(i+1,j+1,1),point(i,j+1,1)])
            for h,dep,mat in [(0,.36,walls)]+([(.35,.23,glow)] if j%7==0 else []):
                poly(mat,[point(i,j,1,h,.34),point(i+1,j,1,h,.34),
                          point(i+1,j,1,h+dep,.34),point(i,j,1,h+dep,.34)])
                poly(walls,[point(i+1,j,1,h,.34),point(i,j,1,h,.34),
                            point(i,j,1,h,-.28),point(i+1,j,1,h,-.28)])
        for i in range(0,sides,4):
            span(chrome if i%8 else walls,point(i,j,1,0,.31),point(i,j+1,1,0,.31),.18,4)
    top=z+n*step
    poly(walls,[point(i,n,1) for i in range(sides)])
    cyl(walls,drift,0,top+1.86,r*.62,3.7,32)
    cyl(glow,drift,0,top+3.75,r*.66,.34,32)
    weather_tower(drift,0,top+3,16)


def terraced_house(x,y,z,w,d,n):
    mat=choice(facades+[ivory,sand])
    h=n*3.45
    box(mat,x,y,z+h*.5,w,d,h)
    for i in range(n):
        for k in [-1,0,1]:
            xx=x+k*w*.275
            m=choice(lit) if R.random()<.27 else choice(glass)
            box(m,xx,y-d/2-.052,z+i*3.45+1.75,w*.177,.16,1.79)
            box(ivory,xx,y-d/2-.13,z+i*3.45+2.77,w*.22,.23,.17)
        if i==1 or i==n-1:
            box(sand,x,y-d/2-.57,z+i*3.45+.27,w*.89,1.36,.22)
            box(iron,x,y-d/2-1.19,z+i*3.45+1.19,w*.89,.15,.15)
            for k in range(7):
                box(iron,x+(k-3)*w*.14,y-d/2-1.19,z+i*3.45+.69,.1,.1,.96)
            box(choice([red,teal,ochre,ivory]),x,y-d/2-.59,z+i*3.45+2.9,w*.91,1.66,.25)
    t=z+h
    if R.random()<.57:
        for side in [-1,1]:
            poly(roof,[(x+side*w*.56,y-d*.55,t),(x+side*w*.56,y+d*.55,t),(x,y+d*.55,t+2.17),(x,y-d*.55,t+2.17)])
            poly(mat,[(x-w*.51,y+side*d*.5,t),(x+w*.51,y+side*d*.5,t),(x,y+side*d*.5,t+2.17)])
        box(sand,x-w*.27,y,t+1.61,.84,.83,2.35)
    else:
        box(ivory,x,y,t+.32,w+.55,d+.61,.69)
        cyl(choice([teal,sand,iron]),x+w*.22,y,t+1.4,1.06,1.92,10)


def wheel(radius=35,top=44):
    # Double truss observation wheel with levelled, glazed passenger gondolas.
    for z in [-2.4,2.4]:
        for k in [-1,1]:
            span(ivory,(k*14,z*4,2),(0,z,top),1.22,10,.69)
            span(teal,(k*12,z*4,3),(0,z,top),.31,8)
        for i in range(108):
            def pt(i,r=radius,y=z):
                a=i*tau/108
                return (r*cos(a),y,top+r*sin(a))
            span(ivory,pt(i),pt(i+1),.38)
            span(turq,pt(i,radius-.48),pt(i+1,radius-.48),.24)
            span(iron,pt(i,radius-2.61),pt(i+1,radius-2.61),.26)
            span(lemon,pt(i,radius-2.61),pt(i+1),.17)
            if i%3==0:
                span(chrome,pt(i,radius-2.6),pt(i+2,3),.115,4)
                span(chrome,pt(i,radius-2.6),pt(i-2,3),.115,4)
            if i%6==0:
                span(turq if i%12 else magenta,pt(i,radius-2.8),pt(i,6),.137,6)
    for i in range(36):
        x=radius*cos(tau*i/36)
        h=top+radius*sin(tau*i/36)
        span(iron,(x,-2.79,h),(x,2.79,h),.26)
        c=[red,teal,ochre,navy][i%4]
        cyl(c,x,0,h+1.03,1.89,.66,10,1.16)
        cyl(ivory,x,0,h-.91,1.45,.69,10,1.82)
        cyl(choice(lit),x,0,h+.05,1.8,1.4,10)
        for j in range(6):
            cyl(c,x+1.77*cos(tau*j/6),1.77*sin(tau*j/6),h,.119,1.42,5)
    span(ivory,(0,-4.7,top),(0,4.7,top),4.74,36)
    span(lemon,(0,-5.1,top),(0,-4.7,top),3.83,36)
    span(red,(0,-5.3,top),(0,-5.1,top),2.94,36)
    for i in range(5):
        a=tau*i/5
        span(lemon,(0,-5.47,top),(sin(a)*2.47,-5.47,top+cos(a)*2.47),.46,5,.11)


def ribbon_pair():
    # Interlocking towers lean apart above a terraced winter garden.
    for side in [-1,1]:
        n=46 if side==1 else 39
        def center(j):
            q=j/n
            return side*(27-15*sin(q*pi)+14*q*q)
        for j in range(n):
            h=4.04*j
            x=center(j)
            w=20+10*sin(j/n*pi+.58)
            d=22+10*cos(j/n*pi*.43)
            box(glass[4 if side>0 else 2],x,0,h+2,w,d,4.17)
            box(ivory,x,0,h+.1,w+1.29,d+1.3,.56)
            box(turq if j%5==1 else chrome,x,-d*.5-.67,h+.1,w+1.31,.11,.18)
            for k in range(9):
                u=x+w*((k+.5)/9-.5)
                if R.random()<.29:
                    box(choice(lit),u,-d*.5-.062,h+2.15,w/9-.23,.15,2.66)
                box(chrome,u+w/18,-d*.5-.12,h+2,.132,.21,4.12)
            for k in [-1,1]:
                for j2 in [-1,1]:
                    span(ivory,(x+k*w/2,j2*d*.5,h),(center(j+1)+k*w/2,j2*d*.5,h+4.1),.8,6)
        for i in range(6):
            box(ivory if i%2==0 else turq,center(n-1),0,n*4.04+i*.77,w+2-i*.8,d+2-i*.8,.67)
        weather_tower(center(n-1),0,n*4.04+4,13)
    for h in (19,94,100):
        box(iron,0,0,h,44,19,4.3)
        box(turq,0,-9.6,h-1.3,44,.24,.68)
        box(glass[3],0,-9.6,h+.46,44,.24,2.64)
        for x in range(-20,21,3):
            box(chrome,x,-9.85,h,.15,.29,4)
    for x in range(-10,11,5):
        plant(x,-4,102,.67)


def beacon():
    # Crescent shaped viewing gallery on a tripod above the tram terminus.
    for i in range(3):
        a=tau*i/3
        v=(17*cos(a),17*sin(a))
        span(sand,(*v,0),(v[0]*.17,v[1]*.17,111),3.86,9,1.68)
        span(lemon,(v[0]*1.18,v[1]*1.18,7),(v[0]*.22,v[1]*.22,109),.39,5)
    cyl(chrome,0,0,66,3.55,132,14,1.45)
    for r,h,d,m in [(11,24,2,ivory),(12,27,4,glass[0]),(13,30,.98,lemon),(9,68,1,turq),
                    (11,95,2,ivory),(16,98,4,chrome),(19,101,1.8,lemon),(17,104,5,glass[2]),
                    (19,107,1.27,ivory),(15,108,1,turq),(11,110,3,navy),(8,112,.64,lemon),
                    (4,122,1,red),(4,125,1,red),(2.8,130,.75,lemon)]:
        cyl(m,0,0,h,r,d,52)
    for i in range(36):
        a=i*tau/36
        cyl(chrome,17*cos(a),17*sin(a),104,.17,5,6)
    for j in [-1,1]:
        for i in range(48):
            def edge_point(k):
                a=(k/48*1.4-.7)*pi
                return (cos(a)*23,sin(a)*22,104+9.7*cos(a-.84)+j*.48)
            span(ivory if j>0 else turq,edge_point(i),edge_point(i+1),.71)
    cyl(ivory,0,0,138,.91,35,8,.23)
    cyl(signal,0,0,155,.56,.81,10)


def crossing(w=269):
    # The spine is shallow enough to let the sunset through under the arches.
    h=15.7
    for side in [-1,1]:
        y=side*6.4
        for x in [-.43*w,-.233*w,.233*w,.43*w]:
            box(sand,x,0,h/2-1,3.85,13.5,h+2)
            box(iron,x,0,h-2.5,5.21,15.2,1.64)
            box(lemon,x,y*1.15,7,.48,.54,9)
        for x in [-.233*w,.233*w]:
            tip=(x*.79,y*.74,69.6)
            span(ivory,(x-3,y,h-1),tip,2.13,9,1.)
            span(ivory,(x+3,y,h-1),tip,2.13,9,1.)
            span(turq if x<0 else lemon,(x,y*1.18,h),tip,.284)
            cyl(signal,tip[0],tip[1],tip[2],.53,1.,6)
            for i in range(1,12):
                for k in [-1,1]:
                    span(chrome if i%4 else lemon,
                         (x+k*i*4.87,y,h+.15),
                         (tip[0]-(tip[0]-x)*(11-i)*.048,y*.77,tip[2]-2.49*(11-i)),.151,4)
        box(teal,0,y,h-1.1,w,1.,2.46)
        box(turq,0,y*1.08,h-.3,w,.31,.29)
        box(ivory,0,y,h+.9,w,.26,.18)
        for x in range(-130,131,5):
            box(chrome,x,y,h+.45,.19,.19,.89)
            if x%15==0:
                box(chrome,x,y,h+2.75,.18,.18,5.5)
                box(warm,x,y,h+5.55,1.33,.43,.26)
    box(asphalt,0,0,h-.32,w,13.52,.76)
    for x in range(-119,111,9):
        y=choice([-3.7,3.7,-1.29,1.29])
        box(choice([ivory,red,teal,ochre,navy]),x,y,h+.72,4.23,1.96,.82)
        box(glass[0],x-.32,y,h+1.42,2.45,1.75,.76)
        box(signal if y>0 else warm,x+2.12,y-.6,h+.84,.16,.48,.28)


def hall():
    # Three overlapping shells made of luminous glass and aluminium ribs.
    for i in range(3):
        x=(i-1)*22
        depth=16+i*3
        r=[16,21,13][i]
        for j in range(23):
            def pt(k,s):
                a=pi*k/23
                high=sin(a)
                return (x+cos(a)*r+high*5,s*depth,high*r*(1.22-.27*s)+3)
            poly(glass[i*2],[pt(j,-1),pt(j+1,-1),pt(j+1,1),pt(j,1)])
            span(sand,pt(j,-1),pt(j,1),.32)
            span(lemon if i==1 else turq,pt(j,-1),pt(j+1,-1),.37)
            poly(choice(glass),[(x,-depth,2),pt(j,-1),pt(j+1,-1)])
            span(chrome,(x,-depth,2),pt(j,-1),.128)
    box(ivory,0,-26,3,83,8,2.96)
    for i in range(-12,12):
        box(choice(lit),3.42*i,-30,3.22,3.21,.23,1.43)


def lighthouse(x,y):
    cyl(basalt,x,y,1,9,4,12)
    cyl(ivory,x,y,16,5,28,20,2.4)
    for h in [10,20,27]:
        cyl(red,x,y,h,5.49-h*.095,4,20,5.09-h*.095)
    cyl(iron,x,y,29,3.8,1,24)
    cyl(lemon,x,y,31,2.3,3.54,16)
    cyl(red,x,y,34,3.1,2.86,20,.32)
    for i in range(9):
        a=i*tau/9
        cyl(iron,x+2.36*sin(a),y+2.36*cos(a),31,.14,3.77,5)
    weather_tower(x,y,34,2)


def schooner(x,y,s,full):
    # A trimaran, with spreaders, shrouds and a rolled or hoisted jib.
    length=13*s
    for t,w,h,c in [(.52,1,.94,ivory),(.44,1.01,.21,teal),(1.03,.94,.26,chrome)]:
        box(c,x,y,t*s,length*w,3.36*s,h*s)
    box(iron,x,y,1.44*s,6.3*s,2.86*s,.82*s)
    box(ivory,x,y,1.93*s,6.5*s,2.94*s,.19*s)
    tip=(x+.78*s,y,15*s)
    span(ivory,(x+.78*s,y,1.81*s),tip,.135*s,6,.086*s)
    span(iron,(x-6.4*s,y,s),tip,.045*s,4)
    span(iron,(x+6.4*s,y,s),tip,.044*s,4)
    if full:
        poly(ivory,[(x-5*s,y,3.25*s),(x+.68*s,y,3.25*s),tip])
        poly(choice([teal,red,ivory]),[(x+6*s,y,2*s),(x+1.02*s,y,4*s),(x+1.12*s,y,13*s)])
    else:
        box(navy,x-2.2*s,y,3.58*s,5.5*s,.46*s,.43*s)
    box(lemon,tip[0],tip[1],tip[2],.22,.22,.22)


def shores():
    # The open sound is only interrupted by the two ends of the bridge.
    for a0,dist,side in [(1.791,288,-1),(-1.67,360,1)]:
        b.place(a0,dist)
        crossing()
        b.flush('Tern crossing')
    b.place(-.282,263,turn=-.196)
    wheel()
    b.flush('Citrus wheel')
    b.place(.264,427,turn=-.24)
    ribbon_pair()
    b.flush('The two ribbons')
    b.place(.724,361,turn=.18)
    beacon()
    b.flush('Compass gallery')
    b.place(-2.84,324,turn=.01)
    beacon()
    b.flush('West gallery')
    b.place(.537,219,turn=-.19)
    hall()
    b.flush('Auditorium')
    b.place(2.42,211,turn=.19)
    hall()
    b.flush('Western halls')
    for a in [-.96,2.26]:
        b.place(a,148)
        lighthouse(0,0)
        b.flush('Sound light')
    log('Landmarks',b.num_faces)
    # Three dissimilar island ridges. No existing town or terrain data.
    b.place(0,0)
    for layer in range(3):
        N=650
        def ridge(i,j):
            angle=i*tau/N
            offset=layer*8.67
            fine=sum(.47**k*sin(2**k*7*angle+offset+k*5.06) for k in range(7))
            alive=max(.018, .5+.36*cos(angle*3.24+.26+layer)+.26*sin(angle*5.1+offset))
            r=[818,1200,1950][layer]*(1+.062*fine+j*.26)
            h=(.108+.044*fine)*r*alive*[.98,1.32,1.56][layer]
            h=h*(1-j*.84)+j*9*sin(angle*19)-5
            return (r*sin(angle),r*cos(angle),h)
        for i in range(N):
            for j in range(5):
                a=j*.25
                poly([pine,basalt,iron][layer],[ridge(i,a),ridge(i+1,a),ridge(i+1,a+.25),ridge(i,a+.25)])
    b.flush('Sound ridges')
    # Place low roofs and individual storefronts on the stepped quays.
    def inlet(a):
        return 1.295<a<2.25 or -2.08<a<-1.25
    def protected(a,near=False):
        return (inlet(a) or abs(a-.264)<.188 or abs(a-.724)<.105 or
                abs(a+.282)<.156 or abs(a+2.84)<.111 or near and (abs(a-.537)<.235 or abs(a-2.42)<.241))
    for i in range(120):
        a=i*tau/120-pi
        if inlet(a):
            continue
        d=164+26*cos(a*3-.41)+12*sin(a*7)
        b.place(a,d)
        w=d*tau/120*1.04
        box(pier,0,118,-2.25,w*1.65,236,8.5)
        box(sand,0,7,1.9,w*1.05,14,.56)
        box(asphalt,0,18,1.98,w*1.17,8,.26)
        box(basalt,0,.34,-.05,w,.56,1.02)
        box(chrome,0,.49,3.1,w,.13,.15)
        for j in [-.45,-.13,.2,.47]:
            cyl(iron,w*j,.5,2.59,.069,.98,4)
            box(iron,w*j,.01,1.21,.27,.27,1.85)
        if i%2:
            box(lemon,0,.025,1.98,w*.94,.31,.13)
        if i%3==1:
            palm(-1,4,2.11)
        if i%3==2:
            plant(.41,9,2.1,1.25)
        if i%2==0:
            cyl(chrome,w*.32,2,5.36,.15,6.4,7,.096)
            cyl(warm,w*.32,2,8.6,.39,.93,8)
        if i%3==2:
            for t in range(3):
                bush(rose if i%2 else lime,t*1.1-2.1,4.4,2.52,.91,.9,.72,6,3)
        if i%4==3:
            box(chrome,2,19,2.74,4.5,1.8,.87)
            box(glass[2],2,19,3.32,2.66,1.77,.64)
            box(warm,-.34,18.39,2.86,.15,.48,.25)
        if i%7==0:
            b.flush('Promenade')
    b.flush('Promenade')
    for i in range(89):
        a=tau*i/89-pi
        if inlet(a) or abs(a-.537)<.192 or abs(a-2.42)<.218:
            continue
        d=206+26*cos(a*3-.41)+11*sin(a*7)
        b.place(a,d,turn=rng(-.11,.11))
        w=tau*d/89*.92
        h=pick(2,6)
        if abs(a+.282)<.18:
            h=2
        terraced_house(0,0,2,w,rng(11,19),h)
        if i%3==1:
            plant(-w*.43,-10,2,1.37)
        if i%9==3:
            b.flush('Stepped harbour street')
    b.flush('Stepped harbour street')
    # Distinct neighbourhoods, with view corridors framing the landmarks.
    for row,(n,d,w) in enumerate([(54,285,27),(64,397,31),(77,526,34),(93,704,37)]):
        for i in range(n):
            a=(i+row*.31)*tau/n-pi
            if (row<2 and protected(a,row==0)) or (row>=2 and inlet(a) and i%4!=0):
                continue
            b.place(a,d+rng(-14,19),turn=rng(-.41,.5))
            scale=.55+.34*cos(4*a+.11)+.19*sin(11*a)
            levels=int(3+[11,24,36,41][row]*max(.25,scale)*rng(.55,1.28))
            if row==0 and scale<.52:
                terraced_house(0,0,2,w*.77,w*.97,levels)
            elif R.random()<.25:
                arc_tower(1.93,w*.47,levels,rng(-.041,.034),rng(-7,7))
            else:
                block(1.86,w*rng(.63,.97),rng(17,31),levels,pick(0,2))
            if len(b.faces)>19500:
                b.flush('Pierside skyline '+str(row))
        b.flush('Pierside skyline '+str(row))
        log('Blocks',row,b.num_faces)
    for i in range(37):
        a=rng(-pi,pi)
        if abs(a-.07)<.24 or abs(a-.64)<.14:
            continue
        b.place(a,rng(97,143),turn=rng(-1.1,.9))
        schooner(0,0,rng(.59,1.1),i%5==2)
    b.flush('Moored dinghies')
    b.place(0,0)
    # Opaque sea for reflections, lit from the sky above.
    ocean=material('Deep water','24607A',.26,.26,weather=.66)
    box(ocean,0,0,-1,9600,9600,1.86)
    b.flush('Basin')
    log('Total polygon count',b.num_faces)


def run():
    shores()
    for i,name in enumerate(['day','sunset','night']):
        if name not in argv and 'all' not in argv and argv:
            continue
        atmosphere(i)
        if 'edit' in argv and name=='day':
            bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'AsterSound.blend'),compress=True)
        target=OUT/(name+('_8k.hdr' if final else '.png'))
        scene.render.filepath=str(target)
        log('Rendering',name)
        bpy.ops.render.render(write_still=True)
        log('Saved',target.name,target.stat().st_size)
    log('Done')


if __name__=='__main__':
    try:
        run()
    except Exception:
        log(traceback.format_exc())
        raise
