import bpy, sys, time
bpy.ops.wm.open_mainfile(filepath='/home/claude/toolbox/toolbox.blend')
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.cycles.samples = int(sys.argv[-3]); sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6; sc.cycles.glossy_bounces = 3; sc.cycles.transmission_bounces = 2; sc.cycles.diffuse_bounces = 3
sc.render.resolution_x = sc.render.resolution_y = int(sys.argv[-2]); sc.render.resolution_percentage = 100
sc.render.film_transparent = False
sc.render.image_settings.file_format = 'PNG'
for f in sys.argv[-1].split(','):
    sc.frame_set(int(f)); sc.render.filepath = f'/tmp/tbr/test_{f}.png'; t = time.time()
    bpy.ops.render.render(write_still=True); print('frame', f, round(time.time() - t, 1), 's')
