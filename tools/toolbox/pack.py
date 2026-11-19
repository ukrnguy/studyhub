# Pack each frame into one 640x1920 image: chest colour (premultiplied), its alpha, and the inside light (B - A), top to bottom.
import os, sys, numpy as np
from PIL import Image
d, out, n = sys.argv[1], sys.argv[2], int(sys.argv[3])
os.makedirs(out, exist_ok=True)
def load(p): return np.asarray(Image.open(p).convert('RGBA')).astype(np.float32) / 255
for f in range(1, n + 1):
    A = load(f'{d}/A_{f:03d}.png'); bp = f'{d}/B_{f:03d}.png'
    B = load(bp) if os.path.exists(bp) else A
    a = A[..., 3:4]; col = A[..., :3] * a
    L = np.clip(B[..., :3] * B[..., 3:4] - col, 0, 1).max(-1)
    L = np.clip(L * 1.15, 0, 1) ** 0.85
    g = lambda x: np.repeat(x[..., None], 3, -1) if x.ndim == 2 else np.repeat(x, 3, -1)
    frame = np.concatenate([col, g(a), g(L)], 0)
    Image.fromarray((frame.clip(0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{out}/p_{f:03d}.png')
print('packed', n)
