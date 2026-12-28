#!/usr/bin/env python3
"""Renders the Ascent rocket with Blender's path tracer into three sheets for public/media/ascent/.

    uv venv -p 3.11 bl && uv pip install -p bl/bin/python bpy==4.5.18 pillow fonttools brotli "numpy<2"
    bl/bin/python tools/ascent-rocket.py sun|sky|glow [frame ...]     (one light per run; frames given = test shots in /tmp)
    bl/bin/python tools/ascent-rocket.py pack                         (joins the frames into the sheets)

The model is our own, with the proportions and materials of a real reusable launcher. The camera is fixed and the
rocket turns, 32 steps for half a turn (the other half looks the same). Each light is its own sheet, so the game can
mix them: sun, open sky, and the glow of its engines. vehicle.js reads the numbers below as CELL, COLS, FRAMES.
"""
import io, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT, TMP = os.path.join(ROOT, 'public/media/ascent'), '/tmp/ascent-rocket'
FRAMES, COLS, W, H, BODY = 32, 8, 128, 640, 560      # cell size in px; BODY = px for a rocket height of 1
RB, RF, PITCH = .045, .0615, math.radians(15)          # tank and fairing radius; the camera looks up from below
LIGHT = sys.argv[1] if len(sys.argv) > 1 else 'sun'
os.makedirs(TMP, exist_ok=True)

if LIGHT == 'pack':
    for k in ('sun', 'sky', 'glow'):
        sheet = Image.new('RGBA', (W * COLS, H * (FRAMES // COLS)))
        for i in range(FRAMES):
            im = Image.open(f'{TMP}/{k}-{i:02d}.png').convert('RGBA')
            if k != 'glow':                            # run the colour on past the edge, so no dark line shows round the rocket
                a = np.asarray(im, 'f4'); c, m = a[..., :3] * a[..., 3:] / 255, a[..., 3:] / 255
                for n in (3, 9):
                    b = lambda v: sum(np.roll(np.pad(v, ((n, n), (n, n), (0, 0))), (y, x), (0, 1))[n:-n, n:-n] for y in range(-n, n + 1, 3) for x in range(-n, n + 1, 3)) / ((2 * n // 3 + 1) ** 2)
                    bc, bm = b(c), b(m); c, m = np.where(m > .02, c / np.maximum(m, .02), np.where(bm > 1e-3, bc / np.maximum(bm, 1e-3), 0)), np.where((m > .02) | (bm > 1e-3), 1, 0).astype('f4')
                im = Image.fromarray(np.dstack([np.clip(c, 0, 255), np.full(m.shape, 255)]).astype('u1'), 'RGBA')
            sheet.paste(im, (i % COLS * W, i // COLS * H))
        # the outline travels with the glow; the other two are opaque
        (sheet if k == 'glow' else sheet.convert('RGB')).save(f'{OUT}/rocket-{k}.webp', quality=86 if k == 'sun' else 78, alpha_quality=100, method=6)
        print(k, sheet.size, os.path.getsize(f'{OUT}/rocket-{k}.webp') // 1024, 'KB')
    sys.exit()

import bpy  # noqa: E402

# ---------- paint: the hull unrolled over half a turn, z from 0 (tail) to 1 (nose) ----------
TW, TH = 1024, 8192
rng = np.random.default_rng(5)
def smooth(w, h, n, amp):                              # soft noise that joins up left to right
    a = rng.random((n[1], n[0])).astype('f4'); a = np.concatenate([a, a, a], 1)
    im = Image.fromarray((a * 255).astype('u1')).resize((w * 3, h), Image.BICUBIC)
    return (np.asarray(im, 'f4')[:, w:w * 2] / 255 - .5) * 2 * amp
Z = (1 - (np.arange(TH) + .5) / TH)[:, None]
px = lambda z: int((1 - z) * TH)
sst = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def paint():
    col = np.full((TH, TW, 3), (.80, .80, .785), 'f4'); rough = np.full((TH, TW), .36, 'f4'); bump = np.zeros((TH, TW), 'f4')
    col *= (1 + smooth(TW, TH, (6, 40), .035) + smooth(TW, TH, (40, 300), .02))[..., None]
    bump += smooth(TW, TH, (9, 90), .5) + smooth(TW, TH, (24, 60), .3)                      # thin metal is never quite flat
    # soot: what the engines blow back up a stage that has flown before, washed off in bands where the tanks were frosted
    soot = sst(.56, .05, Z) * .62 + sst(.24, .06, Z) * .3
    soot = soot * (1 + smooth(TW, TH, (60, 7), .55) + smooth(TW, TH, (140, 14), .35) + smooth(TW, TH, (7, 24), .3))
    soot *= 1 - .55 * sst(.33, .345, Z) * sst(.52, .5, Z)
    soot = np.clip(soot, 0, .9) * (Z < .592)
    col = col * (1 - soot[..., None]) + np.array((.055, .048, .042), 'f4') * soot[..., None]; rough += soot * .4
    def ring(z, w, d, b=-1.0):
        a, e = px(z + w / 2), px(z - w / 2); col[a:e] *= d; bump[a:e] += b * 3
    for z in np.arange(.10, .58, .0305): ring(z, .0007, .8)                                    # barrel welds
    for z in (.68, .71, .74, .77): ring(z, .0007, .84)
    for z in (.802, .845, .91): ring(z, .0012, .62)
    ring(.592, .003, .35); ring(.668, .003, .35)
    a, e = px(.665), px(.594); n = smooth(TW, e - a, (90, 40), .006)                            # carbon interstage
    col[a:e] = np.array((.021, .022, .025), 'f4') + n[..., None]; rough[a:e] = .42
    for x in range(0, TW, 64): bump[a:e, x:x + 5] -= 2.5; col[a:e, x:x + 3] *= .5
    a, e = px(.5925), px(.5865); col[a:e] = (.78, .17, .025)                                    # one thin orange band
    a, e = px(.8), px(.7965); col[a:e] = (.78, .17, .025)
    col[px(1):px(.802), :3] *= .45; bump[px(1):px(.802), :4] -= 3                               # fairing halves meet
    for z in np.arange(.815, .93, .012): col[px(z):px(z) + 7, 14:21] *= .55                      # its latches
    for z, x, s in ((.735, 300, 44), (.72, 760, 34), (.875, 610, 52), (.15, 180, 40)):           # access hatches
        c = Image.new('L', (TW, TH), 0); ImageDraw.Draw(c).rounded_rectangle((x, px(z), x + s * 2, px(z) + s * 3), 14, outline=255, width=4); m = np.asarray(c, 'f4') / 255; col[:] *= (1 - .55 * m)[..., None]; bump[:] -= m * 2
    # the name, up the side
    from fontTools.ttLib import TTFont
    f = TTFont(f'{ROOT}/public/fonts/barlow-condensed-latin-700-normal.woff2'); f.flavor = None; b = io.BytesIO(); f.save(b); b.seek(0)
    size, sx = 330, TW / (math.pi * RB * TH)                                                    # px across per px up
    font = ImageFont.truetype(b, size); t = 'STUDYHUB'; gap = 58
    wd = int(sum(font.getlength(c) + gap for c in t)); im = Image.new('L', (wd, size + 40), 0); d = ImageDraw.Draw(im); x = 0
    for c in t: d.text((x, 0), c, 255, font=font); x += font.getlength(c) + gap
    im = im.rotate(90, expand=True); im = im.resize((int(im.width * sx), im.height), Image.LANCZOS); m = Image.new('L', (TW, TH), 0)
    m.paste(im, (int(TW * .5 - im.width / 2), px(.44) - im.height // 2)); k = (np.asarray(m, 'f4') / 255 * (.93 + smooth(TW, TH, (200, 300), .1)))[..., None]
    col[:] = col * (1 - k) + np.array((.016, .022, .034), 'f4') * k
    return np.clip(col, 0, 1), np.clip(rough, .1, 1), bump

def image(name, a):
    a = a if a.ndim == 3 else np.repeat(a[..., None], 3, 2)
    im = bpy.data.images.new(name, a.shape[1], a.shape[0], float_buffer=True, is_data=True)
    im.pixels.foreach_set(np.concatenate([a[::-1], np.ones(a.shape[:2] + (1,), 'f4')], 2).astype('f4').ravel()); im.pack(); return im

# ---------- materials ----------
def mat(name, color=(.5, .5, .5), rough=.5, metal=0., emit=0., coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .15
    if emit: b.inputs['Emission Color'].default_value = (1, 1, 1, 1); b.inputs['Emission Strength'].default_value = emit
    return m
def hull_mat():
    c, r, bp = paint(); m = mat('hull', coat=.25); t = m.node_tree; b = t.nodes['Principled BSDF']
    for n, a in (('Base Color', c), ('Roughness', r)):
        i = t.nodes.new('ShaderNodeTexImage'); i.image = image(n, a); t.links.new(i.outputs[0], b.inputs[n])
    i = t.nodes.new('ShaderNodeTexImage'); i.image = image('bump', (bp - bp.min()) / (np.ptp(bp) + 1e-6)); k = t.nodes.new('ShaderNodeBump')
    k.inputs['Strength'].default_value = .35; k.inputs['Distance'].default_value = .012; t.links.new(i.outputs[0], k.inputs['Height']); t.links.new(k.outputs[0], b.inputs['Normal'])
    return m

# ---------- shapes (scene units: rocket height = 10) ----------
S = 10
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
root = bpy.data.objects.new('root', None); scene.collection.objects.link(root)
def add(name, verts, faces, m, uvs=None, flat=False, parent=root):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(c * S for c in v) for v in verts], [], faces); me.materials.append(m)
    if uvs:
        l = me.uv_layers.new(); l.data.foreach_set('uv', [c for f in uvs for p in f for c in p])
    if not flat: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update(); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); o.parent = parent; return o
def lathe(name, prof, m, n=128, at=(0, 0), hull=False):
    v, f, uv = [], [], []
    for r, z in prof: v += [(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    for j in range(len(prof) - 1):
        for i in range(n):
            f.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
            uv.append([(2 * i / n, prof[j][1]), (2 * (i + 1) / n, prof[j][1]), (2 * (i + 1) / n, prof[j + 1][1]), (2 * i / n, prof[j + 1][1])])
    return add(name, v, f, m, uv if hull else None)
def box(name, c, s, m, ang=0., bevel=.0006, tilt=0.):          # c: (out from the axis, along the ring, up)
    v = [(x * s[0] / 2, y * s[1] / 2, z * s[2] / 2) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    ct, st = math.cos(tilt), math.sin(tilt); v = [(x * ct - z * st + c[0], y + c[1], x * st + z * ct + c[2]) for x, y, z in v]
    ca, sa = math.cos(ang), math.sin(ang); v = [(x * ca - y * sa, x * sa + y * ca, z) for x, y, z in v]
    o = add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, flat=True)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel * S; b.segments = 2
    return o

HULL = hull_mat()
BLACK = mat('carbon', (.022, .023, .026), .38, coat=.4); LEG = mat('leg', (.05, .05, .054), .42, coat=.3); FIN = mat('fin', (.30, .285, .265), .42, 1.)
STEEL = mat('steel', (.42, .40, .38), .34, 1.); BELL = mat('bell', (.36, .31, .27), .3, 1.); DUCT = mat('duct', (.55, .55, .55), .45); DARK = mat('dark', (.02, .02, .022), .7)

nose = [(RF * max(0, 1 - ((z - .905) / .095) ** 1.9) ** .62, z) for z in (.905 + .095 * math.sin(math.pi / 2 * i / 40) for i in range(41))]
prof = [(RB, .045 + .0125 * i) for i in range(58)] + [(RB, .772), (RB * 1.01, .775), (RF * .97, .7975), (RF, .8015)] + [(RF, .8015 + .0115 * i) for i in range(1, 9)] + nose
prof = [(max(r, .0004), z) for r, z in prof]
lathe('hull', prof, HULL, 160, hull=True)
lathe('skirt', [(RB, .0465), (RB * 1.035, .044), (RB * 1.05, .012), (RB * 1.03, .006), (RB * .97, .006), (0.0005, .011)], BLACK)
for z in (.594, .666): lathe('flange', [(RB, z - .0018), (RB * 1.022, z - .0012), (RB * 1.022, z + .0012), (RB, z + .0018)], STEEL)

LIT = LIGHT == 'glow'
THROAT = mat('throat', (.05, .05, .05), .6, emit=16 if LIT else 0)
bell = [(.0048, .008), (.0052, .001), (.0046, -.003), (.0062, -.008), (.0088, -.016), (.0105, -.026), (.0114, -.036), (.0109, -.036), (.0098, -.026), (.0080, -.016), (.0054, -.008), (.0030, -.004)]
spots = [(0, 0)] + [(RB * .7 * math.cos(math.pi / 4 * i), RB * .7 * math.sin(math.pi / 4 * i)) for i in range(8)]
for at in spots:
    lathe('bell', bell, BELL, 40, at); lathe('hot', [(.0002, -.0085), (.0054, -.009)], THROAT, 24, at)
    for z, r in ((-.013, .0084), (-.021, .0103)): lathe('band', [(r, z - .0006), (r + .0005, z), (r, z + .0006)], STEEL, 40, at)
    for a in (0, 2.1, 4.2): box('pipe', (.0075, 0, .002), (.0022, .0022, .016), STEEL, a, .0004).location = (at[0] * S, at[1] * S, 0)

for k in range(2):                                             # cable ducts with their clamps
    a = math.pi * k + .18
    box('duct', (RB + .0012, 0, .318), (.0052, .0088, .53), DUCT, a, .0014); box('duct2', (RB + .0012, 0, .72), (.004, .006, .098), DUCT, a, .001)
    for z in np.arange(.07, .58, .0305): box('clamp', (RB + .0016, 0, float(z)), (.0056, .0104, .0024), STEEL, a, .0004)
for k in range(4):
    a = math.pi / 2 * k + math.pi / 4                          # legs: long tapered shells folded against the tank
    n, v, f = 22, [], []
    for i in range(n + 1):
        u = i / n; z = .022 + .235 * u; half = .0215 * (1 - u) ** .8 + .0035; out = RB + .0115 * (1 - u) ** .7 + .0035
        for j in range(13):
            t = j / 12 * 2 - 1; ang = t * half / RB; r = max(RB - .001, RB + (out - RB) * (1 - abs(t) ** 3.2)); v.append((r * math.cos(a + ang), r * math.sin(a + ang), z))
    for i in range(n):
        for j in range(12): p = i * 13 + j; f.append((p, p + 1, p + 14, p + 13))
    f += [(0, j + 1, j) for j in range(1, 12)]; add('leg', v, f, LEG)
    box('ram', (RB + .0112, 0, .135), (.0034, .0044, .13), STEEL, a, .0014, tilt=.03); box('foot', (RB + .0095, 0, .0185), (.012, .027, .008), STEEL, a, .0015)
    a = math.pi / 2 * k                                        # grid fins: real lattices, swung out
    L, B, T, z = .036, .034, .0062, .628
    box('hinge', (RB + .003, 0, z), (.009, .016, .012), STEEL, a, .001)
    for s in (-1, 1): box('fin', (RB + .008 + L / 2, s * B / 2, z), (L, .0016, T), FIN, a, .0003)
    for s in (0, 1): box('fin', (RB + .008 + L * s, 0, z), (.0016, B, T), FIN, a, .0003)
    for i in range(1, 6): box('fin', (RB + .008 + L * i / 6, 0, z), (.0007, B, T * .85), FIN, a, 0)
    for i in range(1, 6): box('fin', (RB + .008 + L / 2, B * (i / 6 - .5), z), (L, .0007, T * .85), FIN, a, 0)
    box('pod', (RB + .001, .012, .65), (.006, .010, .014), DARK, a + .5, .002)     # cold gas thrusters

# ---------- camera and light ----------
cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = H / BODY * S; co = bpy.data.objects.new('cam', cam); scene.collection.objects.link(co)
# the middle of the rocket sits on row 300 of the cell
co.location = (0, -40 * math.cos(PITCH), .5 * S - 40 * math.sin(PITCH)); co.rotation_euler = (math.pi / 2 + PITCH, 0, 0); cam.shift_y = -(H / 2 - 300) / H; scene.camera = co
def lamp(kind, name, energy, color, d=None, **kw):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = color; o = bpy.data.objects.new(name, l); scene.collection.objects.link(o)
    for k, v in kw.items(): setattr(l, k, v)
    if d:
        from mathutils import Vector
        o.rotation_euler = (-Vector(d)).to_track_quat('-Z', 'Y').to_euler()
    return o
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True; bg = world.node_tree.nodes['Background']
bg.inputs[1].default_value = 0
if LIGHT == 'sun':
    lamp('SUN', 'sun', 4.3, (1, .965, .91), (-.80, -.52, .34), angle=.02)
    lamp('SUN', 'earth', .16, (.5, .7, 1), (.75, -.35, -.55), angle=2.2)      # light off the planet, on the dark side
    bg.inputs[0].default_value = (.5, .62, 1, 1); bg.inputs[1].default_value = .018
elif LIGHT == 'sky':
    bg.inputs[0].default_value = (.86, .92, 1, 1); bg.inputs[1].default_value = .62
else:
    o = lamp('AREA', 'flame', 420, (1, 1, 1), size=.9); o.location = (0, 0, -.9); o.rotation_euler = (math.pi, 0, 0)
    for i in range(3): p = lamp('POINT', f'p{i}', 60, (1, 1, 1), shadow_soft_size=.5); p.location = (0, 0, -.9 - i * 1.3)
    for i in range(6):                                          # the plume also lights the skirt and legs from the sides
        a = math.pi / 3 * i; p = lamp('POINT', f's{i}', 75, (1, 1, 1), shadow_soft_size=.3); p.location = (math.cos(a) * 1.7, math.sin(a) * 1.7, -1.1)

r = scene.render; r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = W, H; r.film_transparent = True; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
c = scene.cycles; c.samples = 160; c.use_denoising = True; c.max_bounces = 5; c.device = 'CPU'; r.use_persistent_data = True; c.filter_width = 1.1
scene.view_settings.view_transform = 'Standard' if LIGHT != 'sun' else 'Filmic'; scene.view_settings.look = 'None' if LIGHT != 'sun' else 'Medium High Contrast'
if LIGHT == 'sun': scene.view_settings.exposure = .75
test = [int(x) for x in sys.argv[2:]]
if test: r.resolution_percentage = 200
for i in test or range(FRAMES):
    root.rotation_euler = (0, 0, math.pi * i / FRAMES); r.filepath = f'{TMP}/{"test-" if test else ""}{LIGHT}-{i:02d}.png'; bpy.ops.render.render(write_still=True)
