# Holiday supply drop: the v2 chest (build2.py) re-dressed as a wrapped present. Same animation, same frames, same
# packing, so chest.js plays it unchanged. Red paper with a gold ribbon cross (a material mask, so it follows the lid's
# bulge), a bow on the lid that rides the bulge, no steel corners, ribs, handles or plate. Writes gift.blend.
# Run: /tmp/bl/bin/python build_gift.py, then render2.py with gift.blend (see README).
import re
src = open('/home/claude/toolbox/build2.py').read()

WRAP = '''
def gift_wrap():
    m, nt, out = mat('wrap')
    tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    paper = bsdf(nt, (0.2, 0.004, 0.008), 0.0, 0.5, **{'Coat Weight': 0.2, 'Coat Roughness': 0.3})
    gold = bsdf(nt, (0.95, 0.66, 0.26), 1.0, 0.22, **{'Anisotropic': 0.5})
    # faint paper grain
    n1 = noise(nt, 300, 3, 0.5, tc)
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.05; bump.inputs['Distance'].default_value = 0.0004
    nt.links.new(n1.outputs['Fac'], bump.inputs['Height'])
    for b in (paper, gold): nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    # ribbon mask: a band down the middle each way, in object space
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc, sep.inputs['Vector'])
    ax = math_node(nt, 'ABSOLUTE', sep.outputs['X']); ay = math_node(nt, 'ABSOLUTE', sep.outputs['Y'])
    bx = math_node(nt, 'LESS_THAN', ax, 0.026); by = math_node(nt, 'LESS_THAN', ay, 0.024)
    mask = math_node(nt, 'MAXIMUM', bx, by)
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(mask, mix.inputs['Fac']); nt.links.new(paper.outputs[0], mix.inputs[1]); nt.links.new(gold.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m
'''
BOW = '''
# ---- present dressing: strip the hardware, add the bow
for o in list(bpy.data.objects):
    if re.match(r'(rib|corner|side|plate$|label$|lidrib|bracket|grip$)', o.name): bpy.data.objects.remove(o, do_unlink=True)
M_GOLD = metal('ribbon', (0.95, 0.66, 0.26), 0.22, aniso=0.5)
BOWZ = LH + 0.004
bow = empty('bow', (0, -(D / 2 + 0.004), BOWZ), parent=hinge)
for s in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.046, minor_radius=0.011, major_segments=48, minor_segments=10)
    t = bpy.context.active_object; t.name = f'loop{s}'; t.data.materials.append(M_GOLD); bpy.ops.object.shade_smooth()
    t.scale = (1.0, 0.62, 1.9); t.rotation_euler = (math.pi / 2, s * 0.45, 0); t.parent = bow; t.location = (s * 0.046, 0, 0.03)
    bpy.ops.mesh.primitive_cube_add(size=1)
    tl = bpy.context.active_object; tl.name = f'tail{s}'; tl.data.materials.append(M_GOLD); tl.scale = (0.075, 0.036, 0.003)
    tl.rotation_euler = (0, 0, s * 0.9 + math.pi / 2); tl.parent = bow; tl.location = (s * 0.03, -0.03, 0.003)
k = bpy.ops.mesh.primitive_uv_sphere_add(radius=0.02, segments=20, ring_count=12); kn = bpy.context.active_object; kn.name = 'knot'
kn.data.materials.append(M_GOLD); bpy.ops.object.shade_smooth(); kn.scale = (1, 0.8, 0.8); kn.parent = bow; kn.location = (0, 0, 0.012)
'''
src = src.replace("M_PAINT = orange_paint('orange', (0.62, 0.058, 0.0))", WRAP + "\nM_PAINT = gift_wrap()")
src = src.replace("M_STEEL = metal('steel', (0.6, 0.6, 0.6), 0.3, aniso=0.5)", "M_STEEL = metal('steel', (0.93, 0.68, 0.3), 0.25, aniso=0.5)")
src = src.replace("cu.body = 'SUPPLY'", "cu.body = 'GIFT'")
src = src.replace('# ---------------------------------------------------------------- animation', BOW + '\n# ---------------------------------------------------------------- animation')
src = src.replace("    lid.data.shape_keys.key_blocks['bulge'].keyframe_insert('value', frame=f)",
                  "    lid.data.shape_keys.key_blocks['bulge'].keyframe_insert('value', frame=f)\n    bow.location = (0, -(D / 2 + 0.004), BOWZ + 0.04 * lid.data.shape_keys.key_blocks['bulge'].value); key(bow, 'location', f)")
src = src.replace('chest2.blend', 'gift.blend')
assert src.count('gift_wrap()') == 2 and 'BOWZ + 0.04' in src and 'gift.blend' in src
exec(compile(src, 'build_gift', 'exec'))
