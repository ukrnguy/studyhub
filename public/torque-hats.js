// Torque's hats for the winter term: a bit of relief from the coursework, so they are not serious.
// Drawn in hat units (one of his cameras is about 0.76 wide). The duck stands on his left camera; the rest cover his whole head,
// both cameras under one shell (on: 'head'). Later they hang on the pegboard. torque.js puts them on, torque-room.js hangs them.
// Nothing here may reach in front of a lens, except the clear visor.
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { fuse } from './torque-body.js';

const PI = Math.PI, std = (color, roughness = 0.5, metalness = 0, x = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...x });
const put = (parent, geo, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
const bar = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);
const side = (r1, r2, h, n = 36) => new THREE.CylinderGeometry(r1, r2, h, n).rotateZ(PI / 2);   // axis along x
const tube = (pts, r, n = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 10);
// A curved sheet: f(u, v) gives a point for u, v in 0..1. closed: u runs all the way round.
function sheet(f, nu, nv, closed = false) {
  const P = [], U = [], I = [], w = closed ? nu : nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) { P.push(...f(i / nu, j / nv)); U.push(i / nu, 1 - j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i, b = j * w + (i + 1) % w; I.push(a, a + w, b, b, a + w, b + w); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}

const both = { side: THREE.DoubleSide };
function label(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

// ---- real headgear, enlarged to go over his whole head. The origin is midway between his lenses; his cameras reach 0.84 to each
// side, and the hoods over his lenses end at height 0.364, so a front edge above 0.4 keeps clear of his eyes.
const D = PI / 180, clamp01 = (v) => Math.min(1, Math.max(0, v)), ease = (v, a, b) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// The form a hat is built on: an egg-shaped dome that turns into straight sides. A place on it is a (angle from the front) and
// t (0 crown, 1 the widest line, beyond 1 down the sides); at() gives the point, out units off the surface.
function form({ w, front, back, z: cz, y0, top, n = 2.25, k = 0.92, m = 0.95, tuck = 0.12 }) {
  const reach = (a) => { const s = Math.abs(Math.sin(a)), c = Math.cos(a); return ((s / w) ** n + (Math.abs(c) / (c > 0 ? front : back)) ** n) ** (-1 / n); };
  return {
    at(a, t, out = 0) {
      const p = Math.min(t, 1) * PI / 2, s = Math.sin(p), c = Math.cos(p), d = Math.max(0, t - 1), r = reach(a) * s ** m * (1 - tuck * d * d) + out * s;
      return [Math.sin(a) * r, y0 + (top - y0) * Math.max(0, c) ** k - d + out * c, cz + Math.cos(a) * r];
    },
    down: (y) => (y < y0 ? 1 + y0 - y : Math.acos(clamp01((y - y0) / (top - y0)) ** (1 / k)) / (PI / 2)),   // t at a height
    over(x, z) { const a = Math.atan2(x, z - cz); return [a, Math.asin(clamp01(Math.hypot(x, z - cz) / reach(a)) ** (1 / m)) / (PI / 2)]; },   // the place above (x, z)
  };
}
// A panel lying on a form with rounded edges. where(u, v) gives [a, t]; lift: how far it stands off, from: where its edges start.
function panel(g, f, where, mat, { lift = 0.03, from = 0, nu = 40, nv = 16, round = 0.03, loop = false } = {}) {
  const step = (i, n) => { const j = Math.min(i, n - i), e = [[0, 0], [0.12, 0.6], [0.5, 0.92], [1, 1]][j] || null, s = e ? e[0] * round : round + (j - 3) / (n / 2 - 3) * (0.5 - round); return [i * 2 > n ? 1 - s : s, e ? e[1] : 1]; };
  return put(g, sheet((u, v) => { const [x, a] = loop ? [u, 1] : step(Math.round(u * nu), nu), [y, b] = step(Math.round(v * nv), nv); return f.at(...where(x, y), from + (lift - from) * Math.min(a, b)); }, nu, nv, loop), mat);
}
// Between two heights, from angle a0 to a1 (degrees). hi and lo are heights, or functions of the angle.
const band = (f, a0, a1, hi, lo) => (u, v) => { const d = a0 + (a1 - a0) * u, h = typeof hi === 'function' ? hi(d) : hi, l = typeof lo === 'function' ? lo(d) : lo; return [d * D, f.down(h) + (f.down(l) - f.down(h)) * v]; };
const edge = (f, a0, a1, y, out, n = 80) => Array.from({ length: n + 1 }, (_, i) => { const d = a0 + (a1 - a0) * i / n; return f.at(d * D, f.down(y(d)), out); });
const print = (g, f, where, out, w, h, draw) => { put(g, sheet((u, v) => f.at(...where(u, v), out), 40, 14), std(0xffffff, 0.5, 0, { ...both, transparent: true, map: label(w, h, draw) })).castShadow = false; };   // lettering on a form
const curve = (pts, r, mat, g, n = 60) => put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 8), mat);
// The chin strap: from both sides of each ear to a slider, then under both cameras to a buckle.
function straps(g, mat, clip, fore, aft) {
  for (const s of [-1, 1]) {
    for (const p of [fore, aft]) curve([[s * p[0], p[1], p[2]], [s * 0.93, (p[1] - 0.24) / 2, p[2] / 2 + 0.03], [s * 0.88, -0.24, 0.06]], 0.017, mat, g, 24);
    put(g, bar(0.05, 0.09, 0.07, 0.015), clip, s * 0.885, -0.24, 0.06);
  }
  curve([[-0.88, -0.24, 0.06], [-0.77, -0.37, 0.15], [-0.5, -0.435, 0.25], [0, -0.43, 0.34], [0.5, -0.435, 0.25], [0.77, -0.37, 0.15], [0.88, -0.24, 0.06]], 0.019, mat, g, 90);
  put(g, bar(0.14, 0.055, 0.04, 0.012), clip, 0.26, -0.436, 0.31);
}

// One mesh per material. No shadows fall on them: on these close-lying shells the lamp's shadow turns into stripes.
function done(g) { fuse(g, g.children.filter((o) => o.name)); g.traverse((o) => { o.receiveShadow = false; }); return g; }

// Worn a little back on his head, which opens the view to his eyes from above.
const tipped = (r) => { const g = new THREE.Group(); g.rotation.x = -r; return g; };

// February: a hockey helmet: two shells that slide over each other, ear guards, and a clear visor.
function hockeyHelmet() {
  const g = tipped(0.05), blue = std(0x0d3a86, 0.24, 0.05, both), deep = std(0x0a2a62, 0.4, 0.05, both), black = std(0x131417, 0.75, 0, both), foam = std(0x2a2b30, 0.95, 0, both), steel = std(0xc4c9d0, 0.3, 0.85), white = std(0xf1efe8, 0.45, 0, both);
  const f = form({ w: 0.96, front: 1.02, back: 1.04, z: -0.27, y0: 0.42, top: 1.16 });
  const rim = (d) => { const A = Math.abs(((d + 180) % 360 + 360) % 360 - 180); return 0.43 - 0.43 * ease(A, 52, 78) - 0.2 * ease(A, 108, 130) + 0.04 * ease(A, 150, 180); };
  panel(g, f, band(f, -180, 180, 1.16, rim), foam, { lift: -0.05, from: -0.05, nu: 140, nv: 40, loop: true });
  panel(g, f, band(f, 84, 276, 1.158, rim), blue, { lift: 0, from: -0.05, nu: 110, nv: 44, round: 0.012 });
  panel(g, f, band(f, -99, 99, 1.158, rim), blue, { lift: 0.045, from: -0.04, nu: 120, nv: 44, round: 0.012 });
  panel(g, f, band(f, -66, 66, (d) => 0.655 - 0.1 * (d / 66) ** 2, (d) => rim(d) + 0.02), blue, { lift: 0.085, from: 0.03, nu: 80, nv: 14, round: 0.09 });   // the brow
  // the double ridge over the crown, and the vents beside it
  for (const s of [-1, 1]) {
    panel(g, f, (u, v) => f.over(s * (0.2 + (u - 0.5) * 0.2 * (1 - 0.35 * v)), 0.42 - 1.35 * v), blue, { lift: 0.095, from: 0.02, nu: 12, nv: 60, round: 0.12 });
    for (const [x, z0, z1] of [[0.42, 0.24, -0.08], [0.45, -0.5, -0.85]]) panel(g, f, (u, v) => f.over(s * (x + (u - 0.5) * 0.09), z0 + (z1 - z0) * v), black, { lift: 0.053, from: 0.03, nu: 10, nv: 20, round: 0.2 });
    panel(g, f, (u, v) => f.over((u - 0.5) * 0.11, s * 0.2 - 0.27 + (v - 0.5) * 0.26), black, { lift: 0.05, from: 0.03, nu: 10, nv: 20, round: 0.2 });
    for (let i = 0; i < 3; i++) panel(g, f, (u, v) => { const d = s * (46 + 28 * u), y = 0.79 - i * 0.085 - 0.05 * u + (0.5 - v) * 0.042; return [d * D, f.down(y)]; }, black, { lift: 0.054, from: 0.03, nu: 22, nv: 8, round: 0.2 });   // the slots at the temples
    for (const [d, y] of [[88, 0.55], [88, 0.2], [100, 0.86]]) { const [x, yy, z] = f.at(s * d * D, f.down(y), 0.052); put(g, side(0.03, 0.03, 0.016, 20), steel, x, yy, z); }
    // the ear guard: a clear loop in a dark frame
    const ear = Array.from({ length: 25 }, (_, i) => { const q = i / 24 * 2 * PI; return [s * (0.965 - 0.03 * (Math.sin(q) < 0 ? 1 : 0)), -0.13 + 0.2 * Math.sin(q), -0.24 + 0.2 * Math.cos(q) * (1 - 0.12 * Math.sin(q))]; });
    curve(ear, 0.022, black, g, 60); const pane = put(g, new THREE.SphereGeometry(0.19, 28, 16).scale(0.12, 1, 1), std(0xdfe8ee, 0.1, 0, { transparent: true, opacity: 0.3, depthWrite: false }), s * 0.95, -0.13, -0.24); pane.castShadow = false;
    print(g, f, (u, v) => [(s * 142 + (u - 0.5) * 36) * D, f.down(0.72 - 0.36 * v)], 0.012, 256, 160, (k, w) => { k.font = '900 150px Arial'; k.textAlign = 'center'; k.lineWidth = 18; k.strokeStyle = '#f4f3ee'; k.fillStyle = '#f2641f'; k.strokeText('01', w / 2, 133); k.fillText('01', w / 2, 133); });
  }
  curve(edge(f, 60, 300, rim, 0.004), 0.013, black, g, 140);
  print(g, f, (u, v) => { const d = (u - 0.5) * 62; return [d * D, f.down(0.93 - 0.17 * v - 0.03 * (d / 31) ** 2)]; }, 0.049, 512, 100, (k, w) => { k.fillStyle = '#f4f3ee'; k.font = 'italic 900 100px Arial'; k.textAlign = 'center'; k.letterSpacing = '6px'; k.fillText('TORQUE', w / 2, 86); });
  // the visor, bolted on at the temples and through the brow
  const low = (d) => -0.29 + 0.27 * Math.abs(d / 74) ** 3.2, hold = (d) => 0.56 - 0.1 * (d / 74) ** 2, glass = std(0xcfe4f2, 0.04, 0.1, { ...both, transparent: true, opacity: 0.17, depthWrite: false, envMapIntensity: 2.2 });
  const v = panel(g, f, band(f, -74, 74, hold, low), glass, { lift: 0.12, from: 0.115, nu: 80, nv: 24 }); v.castShadow = v.receiveShadow = false; v.name = 'visor';
  const line = curve([...edge(f, -74, 74, low, 0.12), ...edge(f, 74, 74, (d) => (low(d) + hold(d)) / 2, 0.12, 1), ...edge(f, 74, 73, hold, 0.12, 1)], 0.009, std(0xe6f1f8, 0.15, 0, { transparent: true, opacity: 0.55 }), g, 120); line.castShadow = false; line.name = 'visor';
  for (const d of [-68, -18, 18, 68]) { const [x, y, z] = f.at(d * D, f.down(hold(d) - 0.05), 0.125), b = put(g, new THREE.CylinderGeometry(0.036, 0.036, 0.03, 20).rotateX(PI / 2), black, x, y, z); b.rotation.y = d * D; }
  straps(g, black, steel, [0.95, 0.02, 0.0], [0.93, -0.12, -0.52]); return done(g);
}

// March: a Ciele GOCap: a tall front panel, a mesh crown, side panels, and a wide flat brim.
function runningCap() {
  const g = tipped(0.13), rust = std(0xc75f22, 0.9, 0, both), amber = std(0xe08a35, 0.88, 0, both), seam = std(0x8d431a, 0.9), dark = std(0x33251d, 0.95, 0, both);
  const f = form({ w: 0.95, front: 0.95, back: 0.98, z: -0.36, y0: 0.4, top: 1.18, n: 2.15, k: 0.95, m: 0.93 }), rim = (d) => 0.17 + 0.25 * Math.cos(d * D), A = 50, brow = (d) => 0.93 - 0.05 * (d / A) ** 2;
  // the mesh: a fine grid of holes
  const mesh = label(64, 64, (k) => { k.fillStyle = '#fff'; k.fillRect(0, 0, 64, 64); k.fillStyle = '#7d5a45'; for (const [x, y] of [[16, 16], [48, 48]]) { k.beginPath(); k.arc(x, y, 9, 0, 7); k.fill(); } }); mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping; mesh.repeat.set(70, 14);
  panel(g, f, band(f, -180, 180, 1.18, rim), dark, { lift: -0.02, from: -0.02, nu: 120, nv: 36, loop: true });
  panel(g, f, band(f, -180, 180, 1.18, 0.8), std(0xd9783a, 0.92, 0, { ...both, map: mesh }), { lift: 0, from: 0, nu: 120, nv: 24, loop: true });
  panel(g, f, band(f, -A, A, brow, rim), rust, { lift: 0.018, from: -0.01, nu: 60, nv: 24, round: 0.015 });
  for (const s of [-1, 1]) {
    const roof = (d) => 0.93 - 0.05 * ease(d, 50, 90) - 0.02 * ease(d, 120, 180);
    panel(g, f, (u, v) => { const [a, t] = band(f, A, 128, roof, rim)(u, v); return [s * a, t]; }, amber, { lift: 0.014, from: -0.01, nu: 50, nv: 24, round: 0.015 });
    panel(g, f, (u, v) => { const [a, t] = band(f, 128, 180, roof, rim)(u, v); return [s * a, t]; }, rust, { lift: 0.014, from: -0.01, nu: 40, nv: 24, round: 0.015 });
    for (const d of [A - 1.6, A + 1.6, 128]) curve(Array.from({ length: 16 }, (_, i) => f.at(s * d * D, f.down(roof(d) + (rim(d) - roof(d)) * i / 15), 0.02)), 0.005, seam, g, 40);
    curve(edge(f, s * A, s * 128, () => 0.6, 0.017, 30), 0.005, seam, g, 40);
    curve(Array.from({ length: 20 }, (_, i) => f.at(...f.over(s * 0.36, 0.3 - i / 19 * 1.2), 0.004)), 0.007, seam, g, 40);
  }
  curve(edge(f, -A, A, brow, 0.018), 0.007, seam, g); curve(edge(f, -180, 180, rim, 0.012), 0.014, rust, g, 160);
  // the brim: flat, a little lower at the sides
  const brim = (u, v, d = 0) => { const q = (u - 0.5) * 2, a = q * 70 * D, [x, , z] = f.at(a, f.down(rim(a / D)), 0), o = 0.47 * Math.cos(q * PI / 2) ** 0.62 * v; return [x * (1 + 0.1 * v * (1 - q * q)), rim(a / D) + d - 0.02 * v, z + o]; };
  put(g, sheet((u, v) => brim(u, v, 0.02), 80, 12), rust); put(g, sheet((u, v) => brim(u, v, -0.012), 80, 12), dark); curve(Array.from({ length: 81 }, (_, i) => brim(i / 80, 1, 0.004)), 0.02, amber, g, 160);
  for (const v of [0.45, 0.72, 0.88]) curve(Array.from({ length: 61 }, (_, i) => brim(0.06 + i / 60 * 0.88, v, 0.021)), 0.004, seam, g, 100);
  print(g, f, (u, v) => { const d = (u - 0.5) * 58; return [d * D, f.down(0.87 - 0.34 * v)]; }, 0.023, 512, 240, (k, w) => { k.fillStyle = '#f6efe2'; k.textAlign = 'center'; k.font = '800 168px Arial Narrow, Arial'; k.fillText('ciele', w / 2, 140); k.font = '500 46px Arial'; k.letterSpacing = '8px'; k.fillText('ATHLETICS', w / 2 + 4, 212); });
  return done(g);
}

// April: an ABUS GameChanger: a smooth hood over the crown, long side panels, and the dark channels between them.
function aeroHelmet() {
  const g = tipped(0.07), shellM = std(0xf0eee8, 0.22, 0.02, both), black = std(0x17191d, 0.6, 0.05, both), gloss = std(0x2c3037, 0.16, 0.5, both), strapM = std(0x1b1d21, 0.8, 0, both), lime = std(0xc8e02a, 0.5);
  const f = form({ w: 0.97, front: 1.06, back: 1.12, z: -0.28, y0: 0.5, top: 1.16, n: 2.15, k: 0.86, m: 0.95 });
  const rim = (d) => { const A = Math.abs(((d + 180) % 360 + 360) % 360 - 180); return 0.43 - 0.13 * ease(A, 40, 100) - 0.2 * ease(A, 105, 138) + 0.12 * ease(A, 148, 180); };
  panel(g, f, band(f, -180, 180, 1.16, (d) => rim(d) + 0.02), black, { lift: -0.03, from: -0.03, nu: 140, nv: 40, loop: true });
  // the hood: from above the front vent, over the crown, narrowing to the tail
  const half = (v) => 0.74 * (1 - 0.5 * ease(v, 0.12, 1)), ring = (y, x, L) => L * Math.max(0, Math.sin(f.down(y) * PI / 2) ** (0.95 * 2.15) - (Math.abs(x) / 0.97) ** 2.15) ** (1 / 2.15);
  const run = (x, v) => -0.28 + ring(0.595, x, 1.06) * (1 - v) - ring(0.95, x, 1.12) * v;
  panel(g, f, (u, v) => { const x = (u - 0.5) * 2 * half(v); return f.over(x, run(x, v)); }, shellM, { lift: 0.075, from: -0.03, nu: 44, nv: 90, round: 0.035 });
  panel(g, f, (u, v) => f.over((u - 0.5) * 0.3 * (1 - 0.3 * v), -0.2 - 0.95 * v), gloss, { lift: 0.088, from: 0.05, nu: 14, nv: 50, round: 0.09 });
  // the front lip, one piece with the side panels
  const top = (A) => 0.505 + 0.42 * ease(A, 38, 122), side1 = (d) => top(Math.abs(d));
  panel(g, f, band(f, -180, 180, side1, rim), shellM, { lift: 0.07, from: -0.02, nu: 200, nv: 22, round: 0.03, loop: true });
  for (const s of [-1, 1]) {
    // the glossy arc along the hood, the ribs across the channel, the slot in the side panel
    panel(g, f, (u, v) => { const q = 0.1 + 0.86 * v, x = half(q) + 0.05 + u * (0.15 - 0.05 * v); return f.over(s * x, run(half(q), q) - 0.03); }, gloss, { lift: 0.035, from: -0.03, nu: 10, nv: 60, round: 0.1 });
    for (let i = 0; i < 3; i++) { const d = 58 + i * 17, y1 = top(d) + 0.01; curve([0, 0.5, 1].map((q) => f.at(s * (d + 9 * q) * D, f.down(y1 + 0.13 * q), 0.012)), 0.02, black, g, 14); }
    panel(g, f, (u, v) => { const A = 34 + 50 * u, m = 0.47 + 0.075 * u; return [s * A * D, f.down(m + 0.012 + (0.5 - v) * (0.03 + 0.085 * u))]; }, black, { lift: 0.076, from: 0.05, nu: 30, nv: 10, round: 0.12 });
    print(g, f, (u, v) => { const r = s > 0 ? u : 1 - u, A = 98 + 42 * r; return [s * A * D, f.down(0.5 + 0.12 * r + (0.5 - v) * 0.24)]; }, 0.075, 512, 200, (k, w, h) => { k.strokeStyle = k.fillStyle = '#23262c'; k.lineWidth = 12; k.beginPath(); k.roundRect(10, 10, w - 20, h - 20, 80); k.stroke(); k.font = '900 136px Arial'; k.textAlign = 'center'; k.fillText('ABUS', w / 2, 149); });
  }
  for (const d of [162, 198]) panel(g, f, (u, v) => [(d + (u - 0.5) * (22 - 8 * v)) * D, f.down(0.72 - 0.34 * v)], black, { lift: 0.076, from: 0.05, nu: 14, nv: 20, round: 0.14 });   // the exhaust slots at the back
  for (const d of [-24, -8, 8, 24]) curve([f.at(d * D, f.down(0.5), 0.03), f.at(d * D, f.down(0.6), 0.03)], 0.02, black, g, 6);
  print(g, f, (u, v) => { const d = (u - 0.5) * 24; return [d * D, f.down(0.83 - 0.12 * v)]; }, 0.081, 256, 92, (k, w, h) => { k.fillStyle = '#d3141b'; k.beginPath(); k.roundRect(3, 3, w - 6, h - 6, 40); k.fill(); k.fillStyle = '#fff'; k.font = '900 62px Arial'; k.textAlign = 'center'; k.fillText('ABUS', w / 2, 68); });
  straps(g, strapM, lime, [0.94, 0.33, 0.12], [0.94, 0.2, -0.5]); return done(g);
}

// January: a rubber duck in a tiny hard hat. Explain the bug to the duck.
function rubberDuck() {
  const g = new THREE.Group(), yellow = std(0xffcf1f, 0.28), beak = std(0xff7a1a, 0.35), black = std(0x111114, 0.15); g.position.set(0, 0.07, 0); g.rotation.y = 0.25; g.scale.setScalar(0.9);
  put(g, new THREE.SphereGeometry(0.25, 40, 28).scale(1, 0.62, 1.2), yellow, 0, 0.13, -0.05); const tail = put(g, new THREE.ConeGeometry(0.1, 0.2, 28), yellow, 0, 0.23, -0.33); tail.rotation.x = -0.75;
  for (const s of [-1, 1]) { const w = put(g, new THREE.SphereGeometry(0.14, 28, 18).scale(0.35, 0.55, 1), yellow, s * 0.23, 0.16, -0.08); w.rotation.x = 0.25; }
  put(g, new THREE.SphereGeometry(0.165, 40, 28), yellow, 0, 0.36, 0.1); put(g, new THREE.SphereGeometry(0.075, 28, 16).scale(1, 0.32, 0.95), beak, 0, 0.335, 0.27); put(g, new THREE.SphereGeometry(0.06, 24, 14).scale(1, 0.25, 0.8), beak, 0, 0.312, 0.26);
  for (const s of [-1, 1]) { put(g, new THREE.SphereGeometry(0.026, 20, 14), black, s * 0.075, 0.395, 0.24); put(g, new THREE.SphereGeometry(0.008, 10, 8), std(0xffffff, 0.2, 0, { emissive: 0xffffff }), s * 0.075 + 0.008, 0.406, 0.263); }
  const h = hardHat(); h.scale.setScalar(0.44); h.position.set(0, 0.45, 0.09); g.add(h); return g;
}

// the hat the duck wears
function hardHat() {
  const g = new THREE.Group(), yellow = std(0xf2b91f, 0.36, 0, { side: THREE.DoubleSide }); g.rotation.x = -0.1; g.position.set(0, 0.02, -0.02);
  const bump = (d, w) => { const k = Math.max(0, 1 - Math.abs(d) / w); return k * k * (3 - 2 * k); };
  const dome = (a, q, out = 0) => {   // a: round the head, 0 at the front. q: 0 at the crown, 1 at the rim
    const p = q * PI / 2, r = Math.sin(p) ** 0.86, x = Math.sin(a) * r * 0.375, z = Math.cos(a) * r * 0.4, fade = Math.min(1, Math.max(0, (Math.cos(a) > 0 ? 0.58 : 0.86) - q) * 5);
    const rib = fade * (0.026 * bump(x, 0.055) + 0.015 * (bump(x - 0.15, 0.04) + bump(x + 0.15, 0.04))), k = 1 + (rib + out) / 0.38;
    return [x * k, 0.05 + 0.36 * Math.cos(p) ** 0.9 * k + rib * 0.3, z * k];
  };
  put(g, sheet((u, v) => {
    const a = u * 2 * PI; if (v <= 0.8) return dome(a, v / 0.8);
    const t = (v - 0.8) / 0.2, front = Math.max(0, Math.cos(a)) ** 1.6, w = 0.035 + 0.13 * front, [x, y, z] = dome(a, 1);   // the brim: out, over a rolled edge, and back in underneath
    const o = t < 0.6 ? t / 0.6 : t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2, d = t < 0.6 ? 0 : t < 0.8 ? (t - 0.6) / 0.2 : 1;
    return [x + Math.sin(a) * w * o, y - 0.018 * o * front - 0.022 * d, z + Math.cos(a) * w * o];
  }, 120, 60, true), yellow);
  put(g, new THREE.CylinderGeometry(0.33, 0.33, 0.06, 40, 1, true), std(0x22242a, 0.85, 0, { side: THREE.DoubleSide }), 0, 0.03, 0);
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const k = c.getContext('2d'); k.fillStyle = '#f1eee6'; k.fillRect(0, 0, 256, 128); k.fillStyle = '#d65f1c'; k.fillRect(0, 100, 256, 28); k.fillStyle = '#1b1c1f'; k.font = '700 78px Arial'; k.textAlign = 'center'; k.fillText('T-01', 128, 80);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  put(g, sheet((u, v) => dome((u - 0.5) * 0.8, 0.6 + v * 0.27, 0.006), 20, 10), std(0xffffff, 0.5, 0, { map, side: THREE.DoubleSide })).castShadow = false;
  return g;
}

// on: 'head' for a hat that covers both cameras; without it, it sits on his left one. hang: how it sits on its hook, when straight on at the usual size does not suit it.
export const HATS = {
  '2027-01': { name: 'Rubber duck in a hard hat', make: rubberDuck, hang: { size: 0.26, up: -0.07 } },
  '2027-02': { name: 'Hockey helmet', make: hockeyHelmet, on: 'head', hang: { size: 0.1 } },
  '2027-03': { name: 'Ciele running cap', make: runningCap, on: 'head', hang: { size: 0.105 } },
  '2027-04': { name: 'ABUS GameChanger helmet', make: aeroHelmet, on: 'head', hang: { size: 0.1 } },
};
