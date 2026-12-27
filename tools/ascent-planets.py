"""Renders the Ascent planets (public/media/ascent/*.webp) from public planet maps. Run only to change the art.

    python3 tools/ascent-planets.py STELLARIUM_TEXTURES EARTH_MAP CLOUD_MAP

STELLARIUM_TEXTURES: /usr/share/stellarium/textures from the Ubuntu package stellarium-data
    (moon_4k.jpg, moon_normals.png: USGS / Clementine; mars.png, neptune.png: NASA/JPL; all public domain.
    jupiter.png: James Hastings-Trew from Cassini pictures; saturn.png and its rings: Bjorn Jonsson; both free to use).
EARTH_MAP, CLOUD_MAP: equirectangular 4096x2048 (NASA Blue Marble; clouds from NASA imagery). npm package
    three-globe carries both, as example/img/earth-blue-marble.jpg and example/clouds/clouds.png.
Every sprite is an orthographic view of a sphere, lit from the upper left like the rest of the scene.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

TEX, EARTH, CLOUDS = sys.argv[1:4]
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'media', 'ascent')
LIGHT = np.array([-.62, .42, .66])
LIGHT /= np.linalg.norm(LIGHT)


def load(path, mode='RGB'):
    a = np.asarray(Image.open(path).convert(mode), np.float32) / 255
    return a if a.ndim == 3 else a[..., None]


def disc(n, x0=-1., x1=1., y0=1., y1=-1., m=None):
    """Unit-sphere points for an n-wide picture of the region x0..x1, y0..y1 (y up)."""
    m = m or n
    y, x = np.mgrid[y0:y1:m * 1j, x0:x1:n * 1j].astype(np.float32)
    r2 = x * x + y * y
    return x, y, np.sqrt(np.clip(1 - r2, 0, 1)), np.sqrt(r2)


def sample(tex, x, y, z, lat0=0., lon0=0., roll=0.):
    """Look the map up where the view centre is lat0/lon0 (degrees)."""
    a, b, c = np.radians([lat0, lon0, roll])
    x, y = x * np.cos(c) - y * np.sin(c), x * np.sin(c) + y * np.cos(c)
    y2, z2 = y * np.cos(a) + z * np.sin(a), z * np.cos(a) - y * np.sin(a)
    lat, lon = np.arcsin(np.clip(y2, -1, 1)), np.arctan2(x, z2) + b
    h, w = tex.shape[:2]
    at = [(.5 - lat / np.pi) * h - .5, ((.5 + lon / 2 / np.pi) % 1) * w - .5]
    return np.stack([map_coordinates(tex[..., k], at, order=1, mode='grid-wrap') for k in range(tex.shape[2])], -1)


def edge(r, px):
    return np.clip((1 - r) / px + .5, 0, 1)


def save(name, rgb, alpha, q=82):
    a = np.concatenate([np.clip(rgb, 0, 1), np.clip(alpha, 0, 1)[..., None]], -1)
    path = os.path.join(OUT, name)
    Image.fromarray((a * 255 + .5).astype(np.uint8), 'RGBA').save(path, quality=q, alpha_quality=90, method=6)
    print(name, a.shape[1], 'x', a.shape[0], os.path.getsize(path) // 1024, 'KB')


def lambert(x, y, z, soft=.12):
    d = x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2]
    return np.clip((d + soft) / (1 + soft), 0, 1)


def moon(n=1000):
    x, y, z, r = disc(n)
    al = sample(load(os.path.join(TEX, 'moon_4k.jpg'), 'L'), x, y, z)[..., 0]
    nm = sample(load(os.path.join(TEX, 'moon_normals.png')), x, y, z) * 2 - 1
    nx, ny = x + nm[..., 0] * 1.5, y + nm[..., 1] * 1.5
    k = 1 / np.sqrt(nx * nx + ny * ny + z * z + 1e-6)
    lit = np.clip(nx * k * LIGHT[0] + ny * k * LIGHT[1] + z * k * LIGHT[2] + .03, 0, 1) ** .7
    v = np.clip((al - .12) * 1.25, 0, 1) * lit * 1.35
    save('moon.webp', np.stack([v * 1.0, v * .985, v * .955], -1), edge(r, 2 / n))


def mars(n=900):
    x, y, z, r = disc(n)
    c = sample(load(os.path.join(TEX, 'mars.png')), x, y, z, 8, MARS_LON)
    lum = c.mean(-1, keepdims=True)
    fine = lum - gaussian_filter(lum[..., 0], n / 60)[..., None]
    c = (c + fine * .9) * lambert(x, y, z)[..., None] ** .8 * 1.25
    rim = np.clip(r, 0, 1) ** 14 * lambert(x, y, z, .2)
    c += rim[..., None] * np.array([.42, .27, .2]) * .5
    save('mars.webp', c, edge(r, 2 / n))


def giant(name, tex, lon, tilt, n=900, gain=1.2):
    x, y, z, r = disc(n)
    c = sample(load(os.path.join(TEX, tex)), x, y, z, 6, lon, tilt) * lambert(x, y, z, .1)[..., None] ** .85 * gain
    save(name, c * (1 - np.clip(r, 0, 1) ** 10 * .35)[..., None], edge(r, 2 / n))


def saturn(n=1300, box=2.35, open_=.3, roll=-14):
    """Globe and rings, the globe's shadow on the rings and the rings passing in front of and behind it."""
    y, x = np.mgrid[box:-box:n * 1j, -box:box:n * 1j].astype(np.float32)
    a = np.radians(roll)
    x, y = x * np.cos(a) - y * np.sin(a), x * np.sin(a) + y * np.cos(a)
    y0 = y / .92                                                        # Saturn is visibly flattened
    r = np.hypot(x, y0)
    z = np.sqrt(np.clip(1 - r * r, 0, 1))
    globe = sample(load(os.path.join(TEX, 'saturn.png')), x, y0, z, 17, 0) * lambert(x, y0, z, .1)[..., None] ** .85 * 1.3
    ga = edge(r, 2 * box / n)
    ring = load(os.path.join(TEX, 'saturn_rings_radial.png'), 'RGBA')[0]
    d = np.hypot(x, y / open_)
    t = np.clip((d - 1.24) / (2.27 - 1.24), 0, 1) * (len(ring) - 1)
    rc = np.stack([np.interp(t, np.arange(len(ring)), ring[:, k]) for k in range(4)], -1)
    ra = rc[..., 3] * ((d > 1.24) & (d < 2.27))
    rgb = rc[..., :3] * 1.25
    dark = (np.hypot(x - 1.0, (y / open_ - .5) * .9) < .95) & (y > 0) & (x > .2)
    rgb = rgb * (1 - gaussian_filter(dark.astype(np.float32), 5) * .85)[..., None]
    front = y < 0
    under = ra * (~front) * (1 - ga)
    over = ra * front
    alpha = np.maximum(ga, np.maximum(under, over))
    col = globe * (ga * (1 - over))[..., None] + rgb * (over + under)[..., None]
    save('saturn.webp', col / np.maximum(alpha, 1e-3)[..., None], alpha)


def earth(name, n, box, lat, lon, roll=0, m=None, q=80, feather=0):
    x, y, z, r = disc(n, *box, m=m)
    land = sample(load(EARTH), x, y, z, lat, lon, roll)
    cl = sample(load(CLOUDS, 'RGBA')[..., 3:4], x, y, z, lat, lon, roll)
    # the map paints shallow seas bright blue: pull all water towards deep ocean
    sea = np.clip((land[..., 2:3] - land[..., 0:1] * 1.25) * 6, 0, 1)
    land = land * (1 - sea) + (land * .32 + np.array([.008, .03, .085])) * sea
    lit = lambert(x, y, z, .18)[..., None]
    base = land ** .82 * 1.25 + np.array([.0, .012, .04])
    c = base * (1 - cl * .95) + cl * .95 * np.array([1., 1., 1.02])
    c = c * lit ** .75 * 1.12
    haze = np.clip(1 - z, 0, 1)[..., None] ** 2.6                       # thicker air towards the limb
    c = c * (1 - haze * .62) + haze * .62 * np.array([.42, .68, 1.]) * (.25 + .75 * lit)
    a = edge(r, (box[1] - box[0]) / n)
    if feather:                                                         # fades out at the cut sides and bottom
        a = a * np.clip((box[1] - np.abs(x)) / feather, 0, 1) * np.clip((y - box[3]) / feather, 0, 1)
    save(name, c, a, q)


MARS_LON = -65
VIEW, LOW = (0, -66), (-36, -72)
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    moon()
    mars()
    giant('jupiter.webp', 'jupiter.png', 60, 4)
    giant('neptune.webp', 'neptune.png', 0, 24, 700, 1.35)
    saturn()
    # low orbit gets its own sharper patch of the globe's top, turned so the horizon shows sea and coast, not Arctic ice
    earth('earth.webp', 900, (-1, 1, 1, -1), *VIEW)
    earth('earth-limb.webp', 1500, (-.62, .62, 1.0, .30), *LOW, m=int(1500 * .7 / 1.24), q=78, feather=.08)
