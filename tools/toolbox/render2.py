# Render pass A (inside lights off) and/or B (on) for given frames. Args: SAMPLES SIZE FRAMES PASSES OUTDIR
import bpy, sys, time
a = sys.argv[sys.argv.index('--') + 1:]
samples, size, frames, passes, out = int(a[0]), int(a[1]), a[2], a[3], a[4]
bpy.ops.wm.open_mainfile(filepath='/home/claude/toolbox/chest2.blend')
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6; sc.cycles.glossy_bounces = 3; sc.cycles.diffuse_bounces = 3; sc.cycles.transparent_max_bounces = 4
sc.render.resolution_x = sc.render.resolution_y = size
sc.render.film_transparent = True
sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = 0.5
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
glow = [m for m in bpy.data.materials if m.name in ('core', 'leak')]
base = {m.name: [n for n in m.node_tree.nodes if n.type == 'EMISSION'][0].inputs['Strength'].default_value for m in glow}
inl = bpy.data.objects['inlight']; e0 = inl.data.energy
def lights(on):
    for m in glow: [n for n in m.node_tree.nodes if n.type == 'EMISSION'][0].inputs['Strength'].default_value = base[m.name] if on else 0.0
    inl.data.energy = e0 if on else 0.0
fl = []
for part in frames.split(','):
    if '-' in part: x, y = map(int, part.split('-')); fl += list(range(x, y + 1))
    else: fl.append(int(part))
for p in passes:
    lights(p == 'B')
    for f in fl:
        sc.frame_set(f); sc.render.filepath = f'{out}/{p}_{f:03d}.png'; t = time.time()
        bpy.ops.render.render(write_still=True); print(p, f, round(time.time() - t, 1), flush=True)
