# Supply drop v2: orange chest, pressure builds under the lid, latches snap, lid blasts open.
# Transparent background with a shadow catcher. Run: /tmp/bl/bin/python build2.py
import bpy, bmesh, math, random
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
exec(open('/home/claude/toolbox/helpers.py').read())

F_LAND, F_T0, F_T1, F_BREAK, F_END = 13, 22, 45, 46, 76
sc = bpy.context.scene; sc.render.fps = 24; sc.frame_start, sc.frame_end = 1, F_END

def sock(node, ident, out=False):
    return next(s for s in (node.outputs if out else node.inputs) if s.identifier == ident)

def orange_paint(name, color, wear=0.8):
    m = painted(name, color, wear=wear, metal=0.05, rough=0.36, coat=0.25)
    nt = m.node_tree
    paint = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.04; ao.only_local = True
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
    sock(mx, 'Factor_Float').default_value = 1.0
    sock(mx, 'A_Color').default_value = (*color, 1)
    grime = ramp(nt, ao.outputs['AO'], 0.35, 0.95, 0.0, 1.0)
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = (0.18, 0.1, 0.06, 1); cr.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(grime, cr.inputs['Fac']); nt.links.new(cr.outputs['Color'], sock(mx, 'B_Color'))
    nt.links.new(sock(mx, 'Result_Color', True), paint.inputs['Base Color'])
    return m

M_PAINT = orange_paint('orange', (0.62, 0.058, 0.0))
M_STEEL = metal('steel', (0.6, 0.6, 0.6), 0.3, aniso=0.5)
M_DARKSTEEL = plain('darksteel', (0.018, 0.018, 0.02), 0.45, 0.7, bumpscale=600)
M_RUBBER = plain('rubber', (0.012, 0.012, 0.012), 0.75, bumpscale=900)
M_FOAM = plain('foam', (0.015, 0.015, 0.017), 0.95, bumpscale=1500)
M_CORE, CORE = emit('core', 18.0)
M_LEAK, LEAK = emit('leak', 80.0)
M_STAMP = plain('stamp', (0.05, 0.05, 0.05), 0.5, 1.0)

W, D, H, LH = 0.52, 0.27, 0.21, 0.075
root = empty('root', (0, 0, 0))
body = box('body', (W, D, H), (0, 0, H / 2), M_PAINT, bevel=0.008, open_top=True, wall=0.005, parent=root)
box('floor', (W - 0.014, D - 0.014, 0.01), (0, 0, 0.006), M_FOAM, bevel=0, parent=root)
# pressed ribs, a steel corner on every vertical edge, a rolled rim
for sx in (-0.17, 0.17):
    for sy in (-1, 1):
        box(f'rib{sx}{sy}', (0.024, 0.007, 0.12), (sx, sy * (D / 2 + 0.002), 0.09), M_PAINT, bevel=0.003, parent=root)
for sx in (-1, 1):
    for sy in (-1, 1):
        box(f'corner{sx}{sy}', (0.028, 0.028, H + 0.004), (sx * (W / 2 - 0.008), sy * (D / 2 - 0.008), H / 2), M_DARKSTEEL, bevel=0.005, parent=root)
box('rim', (W + 0.008, D + 0.008, 0.012), (0, 0, H - 0.004), M_PAINT, bevel=0.004, open_top=True, open_bottom=True, wall=0.004, parent=root)
for sx in (-0.2, 0.2):
    for sy in (-0.1, 0.1):
        cyl(f'foot{sx}{sy}', 0.016, 0.01, (sx, sy, -0.003), M_RUBBER, parent=root)
# side handles
for sx in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.055, minor_radius=0.0075, location=(0, 0, 0), rotation=(0, math.pi / 2, 0), major_segments=48, minor_segments=12)
    t = bpy.context.active_object; t.name = f'side{sx}'; t.scale = (1, 1, 0.5); t.data.materials.append(M_STEEL); bpy.ops.object.shade_smooth()
    t.parent = root; t.location = (sx * (W / 2 + 0.006), 0, H - 0.06)
# stamped plate
box('plate', (0.14, 0.004, 0.036), (0, -(D / 2 + 0.004), 0.085), M_STEEL, bevel=0.0018, parent=root)
cu = bpy.data.curves.new('label', 'FONT'); cu.body = 'SUPPLY'; cu.size = 0.02; cu.extrude = 0.0007; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = 1.3
lab = bpy.data.objects.new('label', cu); bpy.context.collection.objects.link(lab); lab.data.materials.append(M_STAMP)
lab.parent = root; lab.location = (0, -(D / 2 + 0.0064), 0.085); lab.rotation_euler = (math.pi / 2, 0, 0)
# the light inside: a glowing core under a foam tray, and leak strips on all four inner rim edges
box('corepanel', (W - 0.08, D - 0.08, 0.003), (0, 0, 0.016), M_CORE, bevel=0, parent=root)
bpy.ops.object.light_add(type='POINT', location=(0, 0, 0)); inl = bpy.context.active_object; inl.name = 'inlight'
inl.parent = root; inl.location = (0, 0, 0.1); inl.data.energy = 12; inl.data.shadow_soft_size = 0.06
for nm, size, loc in (('leakF', (W - 0.04, 0.004, 0.008), (0, -(D / 2) + 0.006, H + 0.0015)), ('leakB', (W - 0.04, 0.004, 0.008), (0, D / 2 - 0.006, H + 0.0015)),
                      ('leakL', (0.004, D - 0.04, 0.008), (-(W / 2) + 0.006, 0, H + 0.0015)), ('leakR', (0.004, D - 0.04, 0.008), (W / 2 - 0.006, 0, H + 0.0015))):
    box(nm, size, loc, M_LEAK, bevel=0, parent=root)

# lid: subdivided so it can bulge under pressure (shape key), hinged on the back edge
hinge = empty('hinge', (0, D / 2 + 0.004, H + 0.002), parent=root)
bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=10, use_grid_fill=True)
hx, hy, hz = (W + 0.012) / 2, (D + 0.012) / 2, LH / 2
for v in bm.verts: v.co = Vector((v.co.x * 2 * hx, v.co.y * 2 * hy, v.co.z * 2 * hz))
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < -hz + 1e-5], context='FACES')
me = bpy.data.meshes.new('lid'); bm.to_mesh(me); bm.free()
lid = bpy.data.objects.new('lid', me); bpy.context.collection.objects.link(lid); lid.data.materials.append(M_PAINT)
lid.parent = hinge; lid.location = (0, -(D / 2 + 0.004), hz - 0.002)
for p in me.polygons: p.use_smooth = True
lid.shape_key_add(name='Basis'); sk = lid.shape_key_add(name='bulge')
for i, v in enumerate(me.vertices):
    x, y, z = v.co; fx, fy = 1 - (x / hx) ** 2, 1 - (y / hy) ** 2; fz = (z + hz) / (2 * hz)
    co = Vector(v.co)
    if z > hz - 1e-4: co.z += 0.04 * fx * fy
    co.x += 0.007 * (x / hx) * fy * fz; co.y += 0.01 * (y / hy) * fx * fz
    sk.data[i].co = co
s = lid.modifiers.new('wall', 'SOLIDIFY'); s.thickness = 0.005; s.offset = -1
b = lid.modifiers.new('bevel', 'BEVEL'); b.width = 0.008; b.segments = 3; b.limit_method = 'ANGLE'
# lid ribs and the grip
for sx in (-0.15, 0.15):
    box(f'lidrib{sx}', (0.026, D - 0.03, 0.008), (sx, -(D / 2 + 0.004), LH + 0.002), M_PAINT, bevel=0.003, parent=hinge)
for sx in (-0.11, 0.11):
    box(f'bracket{sx}', (0.016, 0.034, 0.05), (sx, -(D / 2 + 0.004), LH + 0.02), M_DARKSTEEL, bevel=0.004, parent=hinge)
cyl('grip', 0.016, 0.23, (0, -(D / 2 + 0.004), LH + 0.042), M_RUBBER, rot=(0, math.pi / 2, 0), verts=40, parent=hinge, bevel=0.004)
cyl('pin', 0.007, W - 0.04, (0, 0, 0), M_STEEL, rot=(0, math.pi / 2, 0), parent=hinge)
box('liplatch', (W - 0.02, 0.007, 0.014), (0, -(D + 0.009), 0.005), M_PAINT, bevel=0.002, parent=hinge)

# steel draw latches: keeper on the lid, lever + loop on the body. Each lever sits under a 'fly' empty so it can break away.
latches = []
for i, sx in enumerate((-0.12, 0.12)):
    box(f'keeper{i}', (0.04, 0.008, 0.016), (sx, -(D + 0.013), 0.012), M_STEEL, bevel=0.002, parent=hinge)
    box(f'base{i}', (0.06, 0.007, 0.035), (sx, -(D / 2 + 0.005), H - 0.04), M_DARKSTEEL, bevel=0.002, parent=root)
    fly = empty(f'fly{i}', (sx, -(D / 2 + 0.01), H - 0.045), parent=root)
    piv = empty(f'piv{i}', (0, 0, 0), parent=fly)
    box(f'lever{i}', (0.05, 0.008, 0.06), (0, -0.003, 0.028), M_STEEL, bevel=0.0028, parent=piv)
    box(f'loop{i}', (0.036, 0.005, 0.03), (0, 0.002, 0.066), M_STEEL, bevel=0.0016, parent=piv)
    cyl(f'rivl{i}', 0.005, 0.064, (0, 0, 0), M_STEEL, rot=(0, math.pi / 2, 0), verts=16, parent=piv)
    latches.append((fly, piv))
# chips that fly when the latches snap
chips = []
rng = random.Random(4)
for i in range(10):
    c = box(f'chip{i}', (0.006 + rng.random() * 0.006, 0.003, 0.004 + rng.random() * 0.005), (0, 0, -5), M_STEEL if i % 2 else M_PAINT, bevel=0.0008, parent=root)
    chips.append(c)

# shadow catcher on the "app surface"
bpy.ops.mesh.primitive_plane_add(size=4, location=(0, 0, 0)); pl = bpy.context.active_object; pl.name = 'catcher'; pl.is_shadow_catcher = True

def area(name, loc, size, energy, color, target=(0, 0, 0.1)):
    bpy.ops.object.light_add(type='AREA', location=loc); L = bpy.context.active_object; L.name = name
    L.data.size = size; L.data.energy = energy; L.data.color = color
    L.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area('key', (-0.35, -0.55, 1.1), 0.35, 45, (1.0, 0.92, 0.85))
area('rimL', (-0.8, 0.6, 0.5), 0.3, 140, (0.65, 0.8, 1.0))
area('rimR', (0.85, 0.5, 0.45), 0.25, 110, (1.0, 0.82, 0.65))
area('top', (0, 0.2, 1.4), 1.0, 8, (1, 1, 1))
area('front', (0.6, -1.0, 0.25), 0.4, 10, (1.0, 0.9, 0.8))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.02, 0.022, 1)
sc.render.film_transparent = True
sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Punchy'
except Exception as e: print('look', e)

cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 38
cam = bpy.data.objects.new('cam', cam_d); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.location = (0.3, -1.05, 0.78)
cam.rotation_euler = (Vector((0, 0.06, 0.2)) - cam.location).to_track_quat('-Z', 'Y').to_euler()

# ---------------------------------------------------------------- animation (one key per frame)
def key(ob, path, f): ob.keyframe_insert(path, frame=f)
def c01(x): return max(0.0, min(1.0, x))
def seg(f, a, b): return c01((f - a) / (b - a))
def back(t, s=1.7): t -= 1; return t * t * ((s + 1) * t + s) + 1
noise = random.Random(7)
jit = [(noise.uniform(-1, 1), noise.uniform(-1, 1), noise.uniform(-1, 1), noise.uniform(-1, 1)) for _ in range(F_END + 2)]
latch_v = [(-0.9, -1.6, 1.4, 22), (0.8, -1.5, 1.6, -18)]   # vx, vy, vz (m/s), spin (rad/s)
chip_v = [(rng.uniform(-1.2, 1.2), rng.uniform(-1.6, -0.6), rng.uniform(0.6, 2.0), rng.uniform(-30, 30)) for _ in chips]
G = 9.8
for f in range(1, F_END + 1):
    sc.frame_set(f)
    # arrival
    if f <= F_LAND:
        t = (f - 1) / (F_LAND - 1); z = 1.1 * (1 - t * t); tilt = -0.09 * (1 - t); ry = 0
    else:
        u = f - F_LAND
        z = 0.02 * math.sin(math.pi * u / 5) if u < 5 else 0.005 * math.sin(math.pi * (u - 5) / 3) if u < 8 else 0.0
        tilt = 0.025 * math.exp(-u / 2.2) * math.cos(u * 1.7); ry = 0
    # tension: shake grows with pressure; after the break a recoil that dies away
    s = seg(f, F_T0, F_T1)
    a = (0.0006 + 0.0045 * s * s) if F_T0 <= f < F_BREAK else 0.0
    if f >= F_BREAK: a = 0.006 * math.exp(-(f - F_BREAK) / 3)
    j = jit[f]
    hop = 0.004 * s ** 3 * max(0, j[3]) if F_T0 <= f < F_BREAK else 0
    rec = -0.012 * math.exp(-(f - F_BREAK) / 2) * math.cos((f - F_BREAK) * 1.3) if f >= F_BREAK else 0
    root.location = (a * j[0], a * j[1] * 0.5, z + hop + rec)
    root.rotation_euler = (a * 3 * j[2], tilt + a * 3 * j[1], a * 2 * j[0])
    key(root, 'location', f); key(root, 'rotation_euler', f)
    # lid: bulges and lifts against the latches, then blasts open past vertical and bounces
    lid.data.shape_keys.key_blocks['bulge'].value = (s ** 1.4) * (1 + 0.08 * j[2] * s) if f < F_BREAK else max(0.0, 1 - (f - F_BREAK) / 3)
    lid.data.shape_keys.key_blocks['bulge'].keyframe_insert('value', frame=f)
    if f < F_BREAK: ang = -(0.04 * s ** 1.3 + 0.01 * s * abs(j[1]))
    else:
        u = f - F_BREAK
        ang = -(2.25 * back(seg(u, 0, 6), 0.4)) if u <= 6 else -(2.0 + 0.25 * math.exp(-(u - 6) / 3) * math.cos((u - 6) * 0.9))
    hinge.rotation_euler = (ang, 0, 0); key(hinge, 'rotation_euler', f)
    # latches strain, then snap off and fly with gravity and spin
    for k, (fly, piv) in enumerate(latches):
        if f < F_BREAK:
            piv.rotation_euler = (0.1 * s + 0.03 * s * j[k], 0, 0); fly.location = (fly.location.x, fly.location.y, fly.location.z)
            fly['home'] = list(fly.location) if 'home' not in fly else fly['home']
            fly.location = Vector(fly['home'])
        else:
            tt = (f - F_BREAK) / 24; vx, vy, vz, sp = latch_v[k]; h = Vector(fly['home'])
            fly.location = (h.x + vx * tt, h.y + vy * tt, h.z + vz * tt - 0.5 * G * tt * tt)
            piv.rotation_euler = (0.1 + sp * tt, sp * 0.4 * tt, 0)
        key(fly, 'location', f); key(piv, 'rotation_euler', f)
    for k, c in enumerate(chips):
        if f < F_BREAK: c.location = (0, 0, -5); c.scale = (0.001,) * 3
        else:
            tt = (f - F_BREAK) / 24; vx, vy, vz, sp = chip_v[k]; ox = -0.12 if k % 2 else 0.12
            c.location = (ox + vx * tt, -(D / 2 + 0.02) + vy * tt, H - 0.02 + vz * tt - 0.5 * G * tt * tt); c.scale = (1, 1, 1)
            c.rotation_euler = (sp * tt, sp * 0.7 * tt, sp * 0.3 * tt)
        key(c, 'location', f); key(c, 'rotation_euler', f); key(c, 'scale', f)
sc.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/toolbox/chest2.blend')
print('saved')
