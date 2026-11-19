# Preview compositor: darkened app background + pass A (alpha) + tinted, bloomed light layer L = B - A.
import sys, numpy as np
from PIL import Image, ImageFilter
def load(p): return np.asarray(Image.open(p).convert('RGBA')).astype(np.float32) / 255
def comp(a_path, b_path, tint, gain=1.0, size=None):
    A, B = load(a_path), load(b_path)
    h, w = A.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]; r = np.sqrt(((xx - w / 2) / w) ** 2 + ((yy - h * 0.45) / h) ** 2)
    bg = np.stack([0.075 - 0.06 * r, 0.065 - 0.052 * r, 0.06 - 0.048 * r], -1).clip(0.01, 1)
    al = A[..., 3:4]
    out = bg * (1 - al) + A[..., :3] * al          # Blender PNG RGBA is straight alpha
    L = np.clip(B[..., :3] * B[..., 3:4] - A[..., :3] * al, 0, 1).max(-1, keepdims=True)  # light as a mask
    L = L * np.array(tint)[None, None, :] * gain
    bl = np.asarray(Image.fromarray((L.clip(0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(w / 28))).astype(np.float32) / 255
    bl2 = np.asarray(Image.fromarray((L.clip(0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(w / 9))).astype(np.float32) / 255
    out = 1 - (1 - out) * (1 - L) * (1 - bl * 1.2) * (1 - bl2 * 0.9)   # screen-add
    return Image.fromarray((out.clip(0, 1) * 255).astype(np.uint8))
if __name__ == '__main__':
    d = sys.argv[1]; frames = sys.argv[2].split(','); tints = [tuple(map(float, t.split(':'))) for t in sys.argv[3].split(',')]
    ims = [comp(f'{d}/A_{int(f):03d}.png', f'{d}/B_{int(f):03d}.png', tints[i % len(tints)], 1.6) for i, f in enumerate(frames)]
    W = ims[0].width; strip = Image.new('RGB', (W * len(ims), W))
    for i, im in enumerate(ims): strip.paste(im, (i * W, 0))
    strip.save(sys.argv[4])
