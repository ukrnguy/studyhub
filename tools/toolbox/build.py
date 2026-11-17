# Builds the StudyHub supply-drop toolbox scene in Blender (bpy), animates it, and saves toolbox.blend.
# Run: /tmp/bl/bin/python build.py
import bpy, bmesh, math
from mathutils import Vector

FPS = 24
F_LAND, F_LATCH_A, F_LATCH_B, F_UNSEAL, F_IDLE = 16, 27, 32, 37, 42
F_OPEN, F_END = 43, 80

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS
sc.frame_start, sc.frame_end = 1, F_END

# ---------------------------------------------------------------- materials
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    return m, nt, out

def bsdf(nt, color, metal=0.0, rough=0.5, **kw):
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    for k, v in kw.items(): b.inputs[k].default_value = v
    return b

def noise(nt, scale, detail=6, rough=0.6, coords=None):
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    if coords is not None: nt.links.new(coords, n.inputs['Vector'])
    return n

def ramp(nt, src, a, b, lo=0.0, hi=1.0):
    r = nt.nodes.new('ShaderNodeMapRange'); r.clamp = True
    r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
    r.inputs['To Min'].default_value = lo; r.inputs['To Max'].default_value = hi
    nt.links.new(src, r.inputs['Value'])
    return r.outputs['Result']

def math_node(nt, op, a, b=None, val=None):
    m = nt.nodes.new('ShaderNodeMath'); m.operation = op
    if isinstance(a, float): m.inputs[0].default_value = a
    else: nt.links.new(a, m.inputs[0])
    if b is not None:
        if isinstance(b, float): m.inputs[1].default_value = b
        else: nt.links.new(b, m.inputs[1])
    return m.outputs[0]

def edge_mask(nt, radius=0.004):
    bev = nt.nodes.new('ShaderNodeBevel'); bev.samples = 8; bev.inputs['Radius'].default_value = radius
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    dot = nt.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    nt.links.new(bev.outputs['Normal'], dot.inputs[0]); nt.links.new(geo.outputs['True Normal'], dot.inputs[1])
    return ramp(nt, dot.outputs['Value'], 0.995, 0.9)  # 0 on flats, 1 on edges

def painted(name, color, wear=0.55, peel=1.0, metal=0.15, rough=0.38, coat=0.35):
    """Powder coat with orange peel, rubbed through to steel on the edges and in scuffs."""
    m, nt, out = mat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    paint = bsdf(nt, color, metal, rough, **{'Coat Weight': coat, 'Coat Roughness': 0.2})
    steel = bsdf(nt, (0.62, 0.6, 0.57), 1.0, 0.32)
    # orange peel + fine scratches as bump
    n1 = noise(nt, 420, 3, 0.5, tc)
    sc_tc = nt.nodes.new('ShaderNodeMapping'); sc_tc.inputs['Scale'].default_value = (1, 1, 60); nt.links.new(tc, sc_tc.inputs['Vector'])
    n2 = noise(nt, 30, 8, 0.7, sc_tc.outputs['Vector'])
    scratch = ramp(nt, n2.outputs['Fac'], 0.66, 0.7)
    bump_h = math_node(nt, 'ADD', math_node(nt, 'MULTIPLY', n1.outputs['Fac'], 0.6 * peel), math_node(nt, 'MULTIPLY', scratch, -0.4))
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.08; bump.inputs['Distance'].default_value = 0.0006
    nt.links.new(bump_h, bump.inputs['Height'])
    for b in (paint, steel): nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    # roughness variation: hand-polished patches
    n3 = noise(nt, 9, 4, 0.5, tc)
    nt.links.new(ramp(nt, n3.outputs['Fac'], 0.3, 0.7, rough - 0.12, rough + 0.14), paint.inputs['Roughness'])
    # wear: edges x breakup noise, plus a few scratches through to metal
    n4 = noise(nt, 55, 8, 0.75, tc)
    brk = ramp(nt, n4.outputs['Fac'], 0.42, 0.62)
    wearm = math_node(nt, 'MULTIPLY', edge_mask(nt), brk)
    wearm = math_node(nt, 'MAXIMUM', math_node(nt, 'MULTIPLY', wearm, wear * 1.6), math_node(nt, 'MULTIPLY', scratch, 0.35 * wear))
    wearm = math_node(nt, 'MINIMUM', wearm, 1.0)
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(wearm, mix.inputs['Fac']); nt.links.new(paint.outputs[0], mix.inputs[1]); nt.links.new(steel.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m

def metal(name, color, rough=0.25, aniso=0.0, tarnish=0.0):
    m, nt, out = mat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    b = bsdf(nt, color, 1.0, rough, **({'Anisotropic': aniso} if aniso else {}))
    n = noise(nt, 18, 6, 0.6, tc)
    nt.links.new(ramp(nt, n.outputs['Fac'], 0.35, 0.75, rough - 0.08, rough + 0.12), b.inputs['Roughness'])
    if tarnish:
        dark = tuple(c * 0.55 for c in color)
        mixc = nt.nodes.new('ShaderNodeMix'); mixc.data_type = 'RGBA'
        nt.links.new(ramp(nt, noise(nt, 6, 5, 0.6, tc).outputs['Fac'], 0.45, 0.7, 0, tarnish), mixc.inputs['Factor'])
        mixc.inputs['A'].default_value = (*color, 1); mixc.inputs['B'].default_value = (*dark, 1)
        nt.links.new(mixc.outputs['Result'], b.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.05
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 80); nt.links.new(tc, mp.inputs['Vector'])
    nt.links.new(noise(nt, 40, 4, 0.5, mp.outputs['Vector']).outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    return m

def plain(name, color, rough=0.6, metal_=0.0, bumpscale=0.0):
    m, nt, out = mat(name)
    b = bsdf(nt, color, metal_, rough)
    if bumpscale:
        tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
        bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.15
        nt.links.new(noise(nt, bumpscale, 4, 0.5, tc).outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    return m

def wood(name):
    m, nt, out = mat(name)
    tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.6, 6, 1); nt.links.new(tc, mp.inputs['Vector'])
    w = nt.nodes.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'Y'
    w.inputs['Scale'].default_value = 1.4; w.inputs['Distortion'].default_value = 14; w.inputs['Detail'].default_value = 10; w.inputs['Detail Roughness'].default_value = 0.7
    nt.links.new(mp.outputs['Vector'], w.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.elements[0].color = (0.028, 0.014, 0.007, 1); cr.color_ramp.elements[1].color = (0.06, 0.032, 0.016, 1)
    nt.links.new(w.outputs['Fac'], cr.inputs['Fac'])
    b = bsdf(nt, (0.1, 0.05, 0.03), 0.0, 0.5)
    nt.links.new(cr.outputs['Color'], b.inputs['Base Color'])
    n = noise(nt, 25, 6, 0.6, tc)
    nt.links.new(ramp(nt, n.outputs['Fac'], 0.3, 0.7, 0.35, 0.7), b.inputs['Roughness'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.12
    nt.links.new(w.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    nt.links.new(b.outputs[0], out.inputs['Surface'])
    return m

def emit(name, strength):
    m, nt, out = mat(name)
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = strength
    e.inputs['Color'].default_value = (1, 1, 1, 1)
    nt.links.new(e.outputs[0], out.inputs['Surface'])
    return m, e

M_PAINT = painted('powder', (0.13, 0.010, 0.007), wear=0.9, metal=0.1, rough=0.36, coat=0.45)
M_TRAY = painted('tray', (0.13, 0.010, 0.007), wear=0.5, metal=0.1, rough=0.36, coat=0.45)
M_LINER = plain('liner', (0.02, 0.02, 0.022), 0.85, bumpscale=300)
M_STEEL = metal('steel', (0.63, 0.62, 0.6), 0.28, aniso=0.5)
M_BRASS = metal('brass', (0.83, 0.58, 0.26), 0.22, tarnish=0.5)
M_RUBBER = plain('rubber', (0.012, 0.012, 0.012), 0.75, bumpscale=900)
M_WOOD = wood('bench')
M_GLOW, GLOW_NODE = emit('glow', 14.0)
M_INSIDE = plain('inside', (0.02, 0.02, 0.022), 0.85, bumpscale=300)
M_TOOLRED = plain('toolred', (0.5, 0.03, 0.02), 0.35)
M_TOOLYEL = plain('toolyel', (0.75, 0.45, 0.02), 0.35)

# ---------------------------------------------------------------- geometry helpers
def box(name, size, loc, material, bevel=0.004, segs=3, open_top=False, open_bottom=False, wall=0.0, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    kill = [f for f in bm.faces if (open_top and f.normal.z > 0.9) or (open_bottom and f.normal.z < -0.9)]
    if kill: bmesh.ops.delete(bm, geom=kill, context='FACES')
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    ob.location = loc; ob.data.materials.append(material)
    if wall:
        s = ob.modifiers.new('wall', 'SOLIDIFY'); s.thickness = wall; s.offset = -1
    if bevel:
        b = ob.modifiers.new('bevel', 'BEVEL'); b.width = bevel; b.segments = segs; b.limit_method = 'ANGLE'
    for p in me.polygons: p.use_smooth = True
    if parent: ob.parent = parent
    return ob

def cyl(name, r, depth, loc, material, rot=(0, 0, 0), verts=32, parent=None, bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    ob = bpy.context.active_object; ob.name = name; ob.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    if bevel: b = ob.modifiers.new('bevel', 'BEVEL'); b.width = bevel; b.segments = 2; b.limit_method = 'ANGLE'
    if parent: ob.parent = parent; ob.location = loc
    return ob

def empty(name, loc, parent=None):
    e = bpy.data.objects.new(name, None); bpy.context.collection.objects.link(e)
    e.location = loc
    if parent: e.parent = parent
    return e

# ---------------------------------------------------------------- the toolbox (all sizes in metres)
W, D, H, LH = 0.52, 0.25, 0.20, 0.052
root = empty('root', (0, 0, 0))
body = box('body', (W, D, H), (0, 0, H / 2), M_PAINT, bevel=0.006, open_top=True, wall=0.004, parent=root)
inner = box('inner', (W - 0.012, D - 0.012, 0.004), (0, 0, 0.004), M_INSIDE, bevel=0, parent=root)
# pressed ribs and a rolled bead on the front and back
for sx in (-0.19, 0.19):
    for sy in (-1, 1):
        box(f'rib{sx}{sy}', (0.022, 0.006, 0.11), (sx, sy * (D / 2 + 0.002), 0.085), M_PAINT, bevel=0.0028, parent=root)
for sy in (-1, 1):
    box(f'bead{sy}', (W - 0.03, 0.005, 0.008), (0, sy * (D / 2 + 0.0015), H - 0.018), M_PAINT, bevel=0.0024, parent=root)
# rubber feet
for sx in (-0.22, 0.22):
    for sy in (-0.09, 0.09):
        cyl(f'foot{sx}{sy}', 0.014, 0.008, (sx, sy, -0.002), M_RUBBER, parent=root)
# side carry handles: steel loops
for sx in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.05, minor_radius=0.006, location=(sx * (W / 2 + 0.004), 0, H - 0.05), rotation=(0, math.pi / 2, 0), major_segments=48, minor_segments=12)
    t = bpy.context.active_object; t.name = f'sidehandle{sx}'; t.scale = (1, 1, 0.5); t.data.materials.append(M_STEEL); bpy.ops.object.shade_smooth(); t.parent = root
    for sy in (-0.045, 0.045):
        box(f'boss{sx}{sy}', (0.008, 0.016, 0.022), (sx * (W / 2 + 0.002), sy, H - 0.05), M_STEEL, bevel=0.002, parent=root)
# brass nameplate with stamped lettering
box('plate', (0.13, 0.004, 0.034), (0, -(D / 2 + 0.003), 0.085), M_BRASS, bevel=0.0018, parent=root)
for sx in (-0.058, 0.058):
    cyl(f'rivet{sx}', 0.0035, 0.004, (sx, -(D / 2 + 0.0055), 0.085), M_BRASS, rot=(math.pi / 2, 0, 0), verts=16, parent=root)
cu = bpy.data.curves.new('label', 'FONT'); cu.body = 'SUPPLY'; cu.size = 0.019; cu.extrude = 0.0006; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = 1.25
lab = bpy.data.objects.new('label', cu); bpy.context.collection.objects.link(lab)
lab.location = (0, -(D / 2 + 0.0052), 0.085); lab.rotation_euler = (math.pi / 2, 0, 0); lab.parent = root
M_STAMP = plain('stamp', (0.16, 0.1, 0.04), 0.5, 1.0); lab.data.materials.append(M_STAMP)

# interior light: a glowing floor panel and a point light, both switched by the light pass
glowpanel = box('glowpanel', (W - 0.06, D - 0.06, 0.002), (0, 0, 0.012), M_GLOW, bevel=0, parent=root)
bpy.ops.object.light_add(type='POINT', location=(0, 0, 0.09)); inlight = bpy.context.active_object; inlight.name = 'inlight'
inlight.data.energy = 7; inlight.data.shadow_soft_size = 0.05; inlight.parent = root
M_LEAK, LEAK_NODE = emit('leak', 30.0)
box('leak', (W - 0.03, 0.006, 0.003), (0, -(D / 2) + 0.004, H + 0.0012), M_LEAK, bevel=0, parent=root)
# a few tools in the main bin, catching the inside light
cyl('tool1', 0.012, 0.2, (-0.06, 0.03, 0.03), M_TOOLRED, rot=(0, math.pi / 2, 0.3), parent=root, bevel=0.003)
cyl('tool1s', 0.004, 0.16, (0.11, 0.072, 0.03), M_STEEL, rot=(0, math.pi / 2, 0.3), parent=root)
cyl('tool2', 0.014, 0.12, (0.08, -0.05, 0.035), M_TOOLYEL, rot=(0, math.pi / 2, -0.2), parent=root, bevel=0.003)

# lid: hinged along the back top edge
hinge = empty('hinge', (0, D / 2 + 0.002, H + 0.002), parent=root)
lid = box('lid', (W + 0.006, D + 0.006, LH), (0, -(D / 2 + 0.002), LH / 2 - 0.002), M_PAINT, bevel=0.007, open_bottom=True, wall=0.004, parent=hinge)
lidpanel = box('lidpanel', (W - 0.08, D - 0.07, 0.006), (0, -(D / 2 + 0.002), LH - 0.001), M_PAINT, bevel=0.004, parent=hinge)
cyl('hingepin', 0.006, W - 0.04, (0, 0, 0), M_STEEL, rot=(0, math.pi / 2, 0), parent=hinge)
# carry handle on the lid: steel brackets and a rubber grip
for sx in (-0.12, 0.12):
    box(f'bracket{sx}', (0.014, 0.03, 0.05), (sx, -(D / 2 + 0.002), LH + 0.02), M_STEEL, bevel=0.004, parent=hinge)
grip = cyl('grip', 0.014, 0.25, (0, -(D / 2 + 0.002), LH + 0.04), M_RUBBER, rot=(0, math.pi / 2, 0), verts=40, parent=hinge, bevel=0.004)
# lid lip at the front, where the latches hook
box('lip', (W - 0.02, 0.006, 0.01), (0, -(D + 0.004) - 0.002, 0.004), M_PAINT, bevel=0.002, parent=hinge)

# latches: brass levers hinged at the bottom on the body front
latches = []
for i, sx in enumerate((-0.05, 0.05)):
    base = box(f'latchbase{i}', (0.05, 0.006, 0.03), (sx, -(D / 2 + 0.004), H - 0.03), M_BRASS, bevel=0.002, parent=root)
    piv = empty(f'latchpiv{i}', (sx, -(D / 2 + 0.008), H - 0.03), parent=root)
    lev = box(f'latch{i}', (0.042, 0.006, 0.052), (0, -0.002, 0.026), M_BRASS, bevel=0.0025, parent=piv)
    box(f'latchhook{i}', (0.036, 0.012, 0.006), (0, 0.004, 0.052), M_BRASS, bevel=0.0018, parent=piv)
    box(f'latchgrip{i}', (0.026, 0.002, 0.008), (0, -0.0055, 0.016), M_STEEL, bevel=0.0008, parent=piv)
    latches.append(piv)

# cantilever trays: each rides on two parallel arms per end, so it stays level as it swings out
R = 0.10
TRAY_W, TRAY_D, TRAY_H = 0.235, D - 0.02, 0.055
trays = []
for side in (-1, 1):
    tr = empty(f'tray{side}', (side * 0.122, 0, H - TRAY_H / 2 - 0.006), parent=root)
    box(f'trayshell{side}', (TRAY_W, TRAY_D, TRAY_H), (0, 0, 0), M_TRAY, bevel=0.003, open_top=True, wall=0.003, parent=tr)
    box(f'trayliner{side}', (TRAY_W - 0.008, TRAY_D - 0.008, 0.003), (0, 0, -TRAY_H / 2 + 0.004), M_LINER, bevel=0, parent=tr)
    for dx in (-0.04, 0.04):
        box(f'div{side}{dx}', (0.003, TRAY_D - 0.008, TRAY_H - 0.012), (dx, 0, -0.004), M_TRAY, bevel=0.001, parent=tr)
    box(f'divy{side}', (TRAY_W - 0.008, 0.003, TRAY_H - 0.016), (0, 0.03, -0.006), M_TRAY, bevel=0.001, parent=tr)
    # small parts in the bins
    for k in range(5):
        cyl(f'bit{side}{k}', 0.004, 0.03, (-0.08 + 0.008 * k, -0.05, -TRAY_H / 2 + 0.01), M_STEEL, rot=(math.pi / 2, 0, 0), verts=6, parent=tr)
    cyl(f'driver{side}', 0.009, 0.075, (0.07, -0.04, -TRAY_H / 2 + 0.014), M_TOOLRED if side < 0 else M_TOOLYEL, rot=(0, math.pi / 2, 0), parent=tr, bevel=0.002)
    trays.append(tr)
# arms (steel flat bars) on the front and back faces; origins at the pivots on the body.
# Rest angle -10 deg (pointing inward, nearly flat), open angle 120 deg: the tray clears the rim and overhangs the side.
TH0, TH1 = math.radians(-10), math.radians(120)
arms = []
for side, tr in ((-1, trays[0]), (1, trays[1])):
    for sy in (-1, 1):
        for off in (0.04, -0.04):
            ax = side * 0.122 - side * off   # attachment x on the tray front, at rest
            az = H - TRAY_H / 2 - 0.006
            d0 = Vector((-side * math.cos(TH0), 0, math.sin(TH0)))
            P = Vector((ax, sy * (D / 2 + 0.008), az)) - R * d0
            piv = empty(f'armpiv{side}{sy}{off}', P, parent=root)
            box(f'arm{side}{sy}{off}', (R + 0.018, 0.004, 0.013), (R / 2, 0, 0), M_STEEL, bevel=0.0015, parent=piv)
            cyl(f'rivA{side}{sy}{off}', 0.0045, 0.009, (0, 0, 0), M_STEEL, rot=(math.pi / 2, 0, 0), verts=16, parent=piv)
            cyl(f'rivB{side}{sy}{off}', 0.0045, 0.009, (R, 0, 0), M_STEEL, rot=(math.pi / 2, 0, 0), verts=16, parent=piv)
            arms.append((piv, side))

bench = box('bench', (3.0, 2.0, 0.05), (0, 0.3, -0.025), M_WOOD, bevel=0.0, parent=None)

# ---------------------------------------------------------------- lights and camera
def area(name, loc, size, energy, color, target=(0, 0, 0.1)):
    bpy.ops.object.light_add(type='AREA', location=loc); L = bpy.context.active_object; L.name = name
    L.data.size = size; L.data.energy = energy; L.data.color = color
    d = Vector(target) - Vector(loc); L.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return L
area('key', (0.25, -0.35, 1.3), 0.4, 48, (1.0, 0.78, 0.55))
area('rim', (-0.55, 0.8, 0.6), 0.3, 70, (0.75, 0.85, 1.0))
area('rim2', (0.7, 0.7, 0.45), 0.25, 35, (1.0, 0.8, 0.6))
area('kick', (0.8, -0.2, 0.2), 0.3, 6, (1.0, 0.75, 0.55))
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.0035, 0.003, 1)

cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 42; cam_d.dof.use_dof = True; cam_d.dof.aperture_fstop = 5.6
cam = bpy.data.objects.new('cam', cam_d); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.location = (0.26, -0.98, 0.86)
look = Vector((0, 0.02, 0.15)); cam.rotation_euler = (look - cam.location).to_track_quat('-Z', 'Y').to_euler()
focus = empty('focus', (0, -0.1, 0.14)); cam_d.dof.focus_object = focus

# ---------------------------------------------------------------- animation, one key per frame from easing functions
def clamp01(x): return max(0.0, min(1.0, x))
def ease_out_back(t, s=1.7): t -= 1; return t * t * ((s + 1) * t + s) + 1
def ease_in_out(t): return t * t * (3 - 2 * t)
def seg(f, a, b): return clamp01((f - a) / (b - a))

def key(ob, path, f):
    ob.keyframe_insert(path, frame=f)

for f in range(1, F_END + 1):
    sc.frame_set(f)
    # arrival: falls with gravity, lands, one small bounce, settles
    if f <= F_LAND:
        t = (f - 1) / (F_LAND - 1); z = 0.95 * (1 - t * t); tilt = -0.07 * (1 - t)
    else:
        u = f - F_LAND
        z = 0.016 * math.sin(math.pi * u / 6) if u < 6 else 0.004 * math.sin(math.pi * (u - 6) / 4) if u < 10 else 0.0
        tilt = 0.018 * math.exp(-u / 2.5) * math.cos(u * 1.6)
    root.location = (0, 0, z); root.rotation_euler = (0, tilt, 0)
    key(root, 'location', f); key(root, 'rotation_euler', f)
    # latches flip open with a snap
    for piv, fa in zip(latches, (F_LATCH_A, F_LATCH_B)):
        a = 1.25 * ease_out_back(seg(f, fa, fa + 4), 2.6)
        piv.rotation_euler = (a, 0, 0); key(piv, 'rotation_euler', f)
    # lid: unseals a crack (light leaks), then swings back on its hinge
    crack = 0.06 * ease_in_out(seg(f, F_UNSEAL, F_UNSEAL + 4))
    open_a = 1.92 * ease_out_back(seg(f, F_OPEN, F_OPEN + 16), 1.2)
    hinge.rotation_euler = (-(crack + open_a), 0, 0); key(hinge, 'rotation_euler', f)
    # trays: parallel arms sweep from TH0 to TH1; each tray follows the arm tips and stays level
    for (side, tr, f0) in ((-1, trays[0], F_OPEN + 6), (1, trays[1], F_OPEN + 9)):
        th = TH0 + (TH1 - TH0) * ease_out_back(seg(f, f0, f0 + 18), 1.1)
        dx, dz = R * (math.cos(TH0) - math.cos(th)), R * (math.sin(th) - math.sin(TH0))
        tr.location = (side * (0.122 + dx), 0, H - TRAY_H / 2 - 0.006 + dz); key(tr, 'location', f)
    for piv, side in arms:
        f0 = F_OPEN + (6 if side < 0 else 9)
        th = TH0 + (TH1 - TH0) * ease_out_back(seg(f, f0, f0 + 18), 1.1)
        # direction (-side*cos th, sin th): angle from +x is (pi - th) on the right, th on the left; rot_y = -angle
        piv.rotation_euler = (0, (th - math.pi) if side > 0 else -th, 0); key(piv, 'rotation_euler', f)

sc.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath='/home/claude/toolbox/toolbox.blend')
print('saved')
