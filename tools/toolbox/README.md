# Supply-drop toolbox (Blender)

Status (2026-11-17): model, materials and animation done; test stills in approval-stills.png. Waiting on Vlad's go-ahead to render.

Setup: `uv venv -p python3.11 /tmp/bl && uv pip install -p /tmp/bl/bin/python bpy numpy pillow` (bpy 5.0.1).
Build: `/tmp/bl/bin/python build.py` writes toolbox.blend. Test: `render_test.py SAMPLES SIZE FRAMES` (e.g. `40 540 42,80`).

Frames (24 fps): 1-16 fall, 16-26 settle, 27/32 latches pop, 37-41 lid cracks (seam light), 42 idle hold, 43-80 opening (lid back, trays out on arms).
Plan: pass A = interior lights off (glow, leak, inlight at 0), all 80 frames; pass B = interior lights on (white), frames 36-80.
Light layer L = B - A. Encode one 720x1440 video: A on top, L below. In drop.js draw to a canvas each frame:
A, then L tinted by the tier colour (multiply) and added (lighter), plus a blurred copy for bloom. Gain animates seep/charge/pulse.
Play 1-42 on arrival, hold 42 (CSS shake on the canvas), play 43-80 on tap, hold last frame, then the reveal card.
About 35 s per frame at 720 px, 64 samples, 2 cores: about 75 min total, rendered in chunks under 10 minutes.

## v2 chest (shipped 2026-11-19)
build2.py -> chest2.blend (orange chest, lid bulge shape key, latches snap and fly, lid blasts open; transparent film + shadow catcher).
Frames: 1-13 fall, 21 idle, 22-45 strain (played at 0.5x while held), 46 break, 76 end.
render2.py -- 30 640 1-76 A /tmp/fr ; render2.py -- 30 640 22-76 B /tmp/fr  (about 35 s/frame on 2 cores, 85 min total)
pack.py /tmp/fr /tmp/pk 76 -> 640x1920 frames (colour premultiplied / alpha / inside light); ffmpeg libx264 crf 21 -> public/media/drop/chest.mp4 (250 KB).
Player: public/chest.js (WebGL, tint + bloom live). Fallback: public/drop.js (CSS toolbox).
