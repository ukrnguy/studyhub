# Voxel workshop companion, four growth stages, in a cozy workbench corner. Args after --: STAGE OUT SIZE SAMPLES
import bpy, math, sys
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; STAGE, OUT, SIZE, SAMPLES = int(a[0]), a[1], int(a[2]), int(a[3])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
U = 0.05  # one voxel = 5 cm

def mat(name, col, rough=0.5, metal=0.0, emit=0.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    return m
M = dict(orange=mat('o', (0.75, 0.16, 0.02), 0.38, coat=0.4), dark=mat('d', (0.03, 0.03, 0.035), 0.45), steel=mat('s', (0.55, 0.55, 0.56), 0.3, 1.0),
         eye=mat('e', (0.25, 0.85, 1.0), 0.3, emit=22), core=mat('c', (1.0, 0.55, 0.12), 0.3, emit=8), wood=mat('w', (0.16, 0.08, 0.035), 0.55),
         wood2=mat('w2', (0.17, 0.085, 0.035), 0.6), peg=mat('p', (0.09, 0.07, 0.055), 0.8), lamp=mat('l', (1.0, 0.8, 0.5), 0.3, emit=12),
         mug=mat('m', (0.85, 0.82, 0.76), 0.35), leaf=mat('g', (0.12, 0.35, 0.12), 0.6), pot=mat('t', (0.55, 0.25, 0.12), 0.7),
         sky=mat('k', (0.03, 0.05, 0.14), 0.9, emit=1.0), white=mat('wh', (0.9, 0.9, 0.95), 0.4, emit=0.4), rubber=mat('r', (0.015, 0.015, 0.015), 0.8))

def V(x, y, z, w, d, h, m, bev=0.12):
    """A voxel block: corner (x, y, z), size (w, d, h), all in voxels."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x + w / 2) * U, (y + d / 2) * U, (z + h / 2) * U))
    o = bpy.context.active_object; o.scale = (w * U, d * U, h * U); o.data.materials.append(M[m])
    bpy.ops.object.transform_apply(scale=True)
    if bev: b = o.modifiers.new('b', 'BEVEL'); b.width = bev * U; b.segments = 2
    return o
def CYL(x, y, z, r, depth, m, axis='x', verts=24):
    rot = {'x': (0, math.pi / 2, 0), 'y': (math.pi / 2, 0, 0), 'z': (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r * U, depth=depth * U, location=(x * U, y * U, z * U), rotation=rot)
    o = bpy.context.active_object; o.data.materials.append(M[m]); b = o.modifiers.new('b', 'BEVEL'); b.width = 0.1 * U; b.segments = 2
    return o

# ---------------- the cozy corner: workbench, pegboard, lamp, mug, plant, a night window with snow
V(-24, -10, -2, 48, 22, 2, 'wood', 0.08)
for i in range(0, 48, 6): V(-24 + i, -10.05, -2, 0.15, 0.1, 2, 'wood2', 0)
V(-26, 12, -2, 52, 1, 34, 'peg', 0)
for xx in range(-22, 24, 4):
    for zz in range(2, 30, 4):
        if not (-6 < xx < 10 and zz > 14): V(xx, 11.8, zz, 0.6, 0.3, 0.6, 'dark', 0)
V(-6, 11.7, 14, 16, 0.4, 14, 'dark', 0.05); V(-5, 11.6, 15, 14, 0.2, 12, 'sky', 0)          # window
for (sx, sz) in [(-3, 25), (1, 22), (6, 26), (3, 18), (-2, 19), (8, 20)]: V(sx, 11.5, sz, 0.5, 0.1, 0.5, 'white', 0)
V(-5, 11.5, 15, 14, 0.15, 1.2, 'white', 0)                                                       # snow on the sill
for (tx, tz, tw, th) in [(-20, 22, 1, 7), (-17, 20, 5, 1), (-17, 24, 1, 5), (15, 21, 1, 8), (18, 23, 4, 1)]: V(tx, 11.2, tz, tw, 0.6, th, 'steel', 0.05)  # tools on the pegboard
V(14, 2, 0, 5, 5, 1, 'dark'); V(16, 4, 1, 1, 1, 10, 'dark'); V(15, 1, 10, 6, 4, 1, 'dark'); V(15.5, 1.5, 9, 5, 3, 1, 'lamp')   # desk lamp
bpy.ops.object.light_add(type='SPOT', location=(18 * U, 3 * U, 8.5 * U)); L = bpy.context.active_object; L.data.energy = 90; L.data.spot_size = 1.3; L.data.spot_blend = 0.6; L.data.color = (1, 0.78, 0.5)
L.rotation_euler = (Vector((0, -2 * U, 2 * U)) - L.location).to_track_quat('-Z', 'Y').to_euler()
V(-19, -4, 0, 3, 3, 4, 'mug'); V(-16.2, -3, 1, 1, 1, 2, 'mug')                                  # mug
V(-14, 4, 0, 4, 4, 3, 'pot'); V(-13.5, 4.5, 3, 3, 3, 2, 'leaf'); V(-13, 5, 5, 2, 2, 2, 'leaf'); V(-12, 4, 4, 1, 1, 3, 'leaf')  # plant
V(-21, 3, 0, 5, 7, 1, 'wood2'); V(-21, 3, 1, 5, 7, 1, 'orange', 0.08)                          # two books

# ---------------- the companion: a one-eyed workshop bot on a chainring unicycle, growing by stage
before = set(bpy.data.objects)
def chainring(cz, r, teeth=18):
    CYL(0, 0, cz, r, 0.9, 'steel', 'x', 32); CYL(0, 0, cz, r * 0.62, 1.0, 'dark', 'x', 32); CYL(0, 0, cz, r * 0.25, 1.4, 'steel', 'x', 16)
    for i in range(teeth):
        ang = 2 * math.pi * i / teeth
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, math.cos(ang) * (r + 0.3) * U, (cz + math.sin(ang) * (r + 0.3)) * U), rotation=(ang, 0, 0))
        o = bpy.context.active_object; o.scale = (0.7 * U, 0.6 * U, 0.7 * U); o.data.materials.append(M['steel'])
    for k in range(5):   # spider arms
        ang = 2 * math.pi * k / 5 + 0.3
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0.55 * U, math.cos(ang) * r * 0.42 * U, (cz + math.sin(ang) * r * 0.42) * U), rotation=(ang, 0, 0))
        o = bpy.context.active_object; o.scale = (0.3 * U, r * 0.7 * U, 0.6 * U); o.data.materials.append(M['steel'])
R = 2.8 + 0.3 * (STAGE - 1)
chainring(R + 0.5, R)
fork_top = 2 * R + 1.2
for s in (-1, 1): V(s * 1.1 - 0.35, -0.5, R + 0.4, 0.7, 1.0, fork_top - R - 0.4, 'dark')
bw, bd, bh = 6.4 + 0.5 * STAGE, 5.6 + 0.3 * STAGE, 6.4 + 0.6 * STAGE
z0 = fork_top
V(-bw / 2, -bd / 2, z0, bw, bd, bh, 'orange', 0.22)                                   # one solid body, growing
fz = z0 + bh * 0.42
V(-bw / 2 + 0.7, -bd / 2 - 0.2, fz, bw - 1.4, 0.3, bh * 0.5, 'dark', 0.25)          # face plate
V(-1.3, -bd / 2 - 0.42, fz + bh * 0.1, 2.6, 0.3, 2.2, 'eye', 0.4)                     # the eye
V(-0.7, -bd / 2 - 0.55, fz + bh * 0.1 + 1.3, 0.8, 0.15, 0.6, 'white', 0.2)          # catch light
bpy.ops.object.light_add(type='POINT', location=(0, (-bd / 2 - 1.5) * U, (fz + bh * 0.1 + 1.1) * U)); el = bpy.context.active_object
el.data.energy = 1.5 + 0.5 * STAGE; el.data.color = (0.3, 0.85, 1.0); el.data.shadow_soft_size = 0.02
if STAGE >= 2:
    CYL(0, -bd / 2 - 0.25, z0 + bh * 0.2, 0.95, 0.4, 'core', 'y', 20)                 # chainring heart
    for s in (-1, 1):                                                                 # arms, attached
        V(s * (bw / 2) + (0 if s > 0 else -1.3), -0.7, z0 + bh * 0.25, 1.3, 1.4, bh * 0.45, 'dark', 0.15)
        V(s * (bw / 2 + 0.65) - 0.85, -0.85, z0 + bh * 0.12, 1.7, 1.7, 1.3, 'steel', 0.15)
top = z0 + bh
V(-0.3, -0.3, top, 0.6, 0.6, 1.4 + 0.5 * STAGE, 'dark', 0.1)
CYL(0, 0, top + 1.7 + 0.5 * STAGE, 0.55, 0.6, 'core' if STAGE >= 3 else 'steel', 'z', 12)
if STAGE >= 3:
    V(bw / 2 - 1.4, -1.2, top - 0.2, 1.8, 2.2, 1.4, 'dark', 0.12); V(bw / 2 - 1.2, -1.45, top, 1.4, 0.3, 0.9, 'lamp', 0.1)   # shoulder lamp
    V(-bw / 2 - 2.3, -1.5, z0 + bh * 0.05, 0.7, 0.7, 4.2, 'steel'); V(-bw / 2 - 2.9, -1.5, z0 + bh * 0.05 + 3.9, 1.9, 0.7, 1.0, 'steel')   # wrench
    V(-bw / 2 - 0.1, -bd / 2 - 0.1, z0 + 0.4, bw + 0.2, bd + 0.2, 0.9, 'dark', 0.1)  # tool belt
if STAGE >= 4:
    V(-2.4, bd / 2, z0 + bh * 0.25, 4.8, 2.2, bh * 0.55, 'dark', 0.15)
    for s in (-1, 1): CYL(s * 1.2, bd / 2 + 1.2, z0 + bh * 0.2, 0.75, 1.2, 'steel', 'z', 16); CYL(s * 1.2, bd / 2 + 1.2, z0 + bh * 0.2 - 0.7, 0.55, 0.3, 'core', 'z', 16)
    for s in (-1, 1): V(s * (bw / 2) - 1.2 + (0.6 if s > 0 else -0.6), -1.4, top - 1.0, 2.4, 2.8, 1.2, 'orange', 0.2)
    V(-bw / 2 + 0.6, -bd / 2 - 0.35, fz + bh * 0.5 + 0.1, bw - 1.2, 0.2, 0.35, 'core', 0.05)   # LED brow
botp = bpy.data.objects.new('bot', None); bpy.context.collection.objects.link(botp)
for o in set(bpy.data.objects) - before - {botp}:
    if o.parent is None: o.parent = botp
botp.rotation_euler = (0, 0, math.radians(-30)); botp.location = (0, -0.05, 0)

# ---------------- light, camera, render
def area(loc, size, e, col, tgt=(0, 0, 0.3)):
    bpy.ops.object.light_add(type='AREA', location=loc); l = bpy.context.active_object; l.data.size = size; l.data.energy = e; l.data.color = col
    l.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area((-1.2, -1.4, 1.4), 0.8, 38, (1.0, 0.78, 0.55)); area((1.4, -0.3, 0.7), 0.5, 26, (0.55, 0.7, 1.0)); area((0.3, 1.2, 1.0), 0.6, 30, (1.0, 0.75, 0.5))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.018, 0.02, 1)
cd = bpy.data.cameras.new('c'); cd.lens = 50; cd.dof.use_dof = True; cd.dof.aperture_fstop = 2.8
cam = bpy.data.objects.new('c', cd); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.location = (0.55, -2.2, 0.95); tgt = Vector((0, 0, 0.42)); cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
fo = bpy.data.objects.new('f', None); bpy.context.collection.objects.link(fo); fo.location = (0, -0.15, 0.4); cd.dof.focus_object = fo
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'
sc.render.resolution_x = sc.render.resolution_y = SIZE; sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Punchy'
except Exception: pass
sc.render.filepath = OUT; bpy.ops.render.render(write_still=True)
print('done', STAGE)
