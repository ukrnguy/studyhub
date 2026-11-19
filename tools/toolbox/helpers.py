import bpy, bmesh, math
from mathutils import Vector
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

