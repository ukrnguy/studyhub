// Torque's hats for the winter term: a bit of relief from the coursework, so they are not serious.
// Drawn in hat units (one of his cameras is about 0.76 wide). The duck stands on his left camera; the rest cover his whole head,
// both cameras under one shell (on: 'head'). Later they hang on the pegboard. torque.js puts them on, torque-room.js hangs them.
// Nothing here may reach in front of a lens.
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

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

// ---- fitted to his head: his two cameras under one shell. The origin is midway between the lenses.
const W = 0.87, FRONT = 0.2, EYE = 0.404, HOOD = 0.392;   // half the shell's width, its front (just behind the hoods), a lens off centre, just outside its hood
// a: round the head from the front, q: 0 crown to 1 rim. The front edge runs over the two hoods and dips a little between them, the
// sides come down over the cameras. The cameras tip and turn under it, so it keeps clear of them in every pose.
// The dip and the arcs belong to the edge; further up the shell is one even curve.
function shell(top, back, low = 0, peak = 0.7) {
  const pow = (v, e) => Math.sign(v) * Math.abs(v) ** e, ease = (t) => t * t * (3 - 2 * t);
  return (a, q, out = 0) => {
    const p = q * PI / 2, r = Math.sin(p) ** 0.72, s = Math.sin(a), c = Math.cos(a), x = pow(s, 0.6) * W, z = pow(c, 0.6) * (c > 0 ? FRONT : back);
    const d = Math.abs(x) - EYE, hood = Math.max(Math.sqrt(Math.max(0, HOOD * HOOD - d * d)), Math.abs(x) < EYE ? 0.33 : 0), t = ease(Math.min(1, Math.max(0, c * 2.2)));
    const even = low + (0.36 - low) * ease(Math.max(0, c)), rim = even + (low + (Math.max(low, hood) - low) * t - even) * q ** 5, up = Math.cos(p), k = 1 + out / 0.5 * r;
    return [x * r * k, rim + (top - rim) * up ** peak + out * up, z * r * k];
  };
}
const patcher = (g, f) => (a0, a1, q0, q1, out, mat, taper = 0) => put(g, sheet((u, v) => f((a0 + a1) / 2 + (u - 0.5) * (a1 - a0) * (1 - taper * (1 - v)), q0 + (q1 - q0) * v, out), 32, 16), mat);
// A label across the front, evenly spaced so the letters keep their shape. w: half its width, as a share of the hat's.
const front = (g, f, w, q0, q1, out, mat) => { const o = put(g, sheet((u, v) => { const t = (u - 0.5) * 2 * w; return f(Math.asin(Math.sign(t) * Math.abs(t) ** (1 / 0.6)), q0 + (q1 - q0) * v, out); }, 40, 10), mat); o.castShadow = false; };
const ring = (f, q, out, n = 90) => Array.from({ length: n + 1 }, (_, i) => f(i / n * 2 * PI, q, out));
// The chin strap: down outside both cameras and under them.
function strap(g, mat, clip, y) {
  const half = [[0.86, y, 0.02], [0.87, -0.1, 0.05], [0.8, -0.32, 0.14], [0.5, -0.43, 0.24]], at = (l, k) => l.map(([a, b, c]) => new THREE.Vector3(a * k, b, c));
  put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...at(half, -1), new THREE.Vector3(0, -0.42, 0.34), ...at(half, 1).reverse()]), 90, 0.016, 8), mat);
  put(g, bar(0.13, 0.05, 0.035, 0.01), clip, 0.26, -0.428, 0.315);
}

// February: a hockey helmet in Edmonton's colours, with his number.
function hockeyHelmet() {
  const g = new THREE.Group(), blue = std(0x0c3f94, 0.3, 0.05, both), black = std(0x131417, 0.7, 0, both), steel = std(0xc4c9d0, 0.3, 0.85), white = std(0xf4f3ee, 0.4, 0, both);
  const f = shell(0.76, 0.66, -0.02, 0.6), patch = patcher(g, f);
  put(g, sheet((u, v) => f(u * 2 * PI, v), 128, 44, true), blue);
  put(g, tube(ring(f, 1, 0.004), 0.016, 180), black);
  // the front half slides over the back half
  put(g, sheet((u, v) => f((u - 0.5) * 3.3, 0.0 + v * 0.93, 0.02), 80, 40), blue);
  put(g, tube([...Array.from({ length: 21 }, (_, i) => f(-1.65, 0.93 - i / 20 * 0.93, 0.02)), ...Array.from({ length: 20 }, (_, i) => f(1.65, (i + 1) / 20 * 0.93, 0.02))], 0.009, 120), black);
  for (const a of [-0.62, 0.62]) patch(a - 0.07, a + 0.07, 0.36, 0.6, 0.024, black);          // vents
  for (const a of [PI - 0.5, PI + 0.5]) patch(a - 0.08, a + 0.08, 0.4, 0.62, 0.006, black);
  patch(-0.3, 0.3, 0.3, 0.52, 0.026, white, 0.1); patch(-0.27, 0.27, 0.32, 0.5, 0.029, std(0xf2641f, 0.4, 0, both), 0.1);   // the raised stripe
  for (const s of [-1, 1]) {
    for (const [a, q] of [[1.45, 0.8], [1.95, 0.8], [1.45, 0.6]]) { const [x, y, z] = f(s * a, q, 0.022); put(g, side(0.02, 0.02, 0.014, 20), steel, x, y, z); }
    put(g, sheet((u, v) => f(s * 2.45 + (u - 0.5) * 0.62, 0.55 + v * 0.3, 0.008), 20, 12), std(0xffffff, 0.5, 0, { ...both, transparent: true, map: label(256, 160, (k, w) => { k.font = '900 150px Arial'; k.textAlign = 'center'; k.lineWidth = 18; k.strokeStyle = '#f4f3ee'; k.fillStyle = '#f2641f'; k.strokeText('01', w / 2, 133); k.fillText('01', w / 2, 133); }) })).castShadow = false;
  }
  front(g, f, 0.58, 0.66, 0.85, 0.028, std(0xffffff, 0.8, 0, { ...both, map: label(512, 110, (k, w, h) => { k.fillStyle = '#efeadd'; k.fillRect(0, 0, w, h); k.fillStyle = '#1b1c1f'; k.font = 'italic 800 80px Arial'; k.textAlign = 'center'; k.fillText('TORQUE', w / 2, 84); }) }));   // his name on a strip of tape
  strap(g, black, steel, 0.02); return g;
}

// March: a Ciele running cap. One brim shades both cameras.
function runningCap() {
  const g = new THREE.Group(), rust = std(0xb3541f, 0.9, 0, both), amber = std(0xe8912f, 0.85, 0, both), cream = std(0xe9dfca, 0.9, 0, both), stitch = std(0x86401c, 0.9), f = shell(0.74, 0.62, 0.0, 0.55), patch = patcher(g, f);
  put(g, sheet((u, v) => f(u * 2 * PI, v), 128, 44, true), rust);
  put(g, tube(ring(f, 0.985, 0.003), 0.01, 180), stitch);
  for (const s of [-1, 1]) {
    patch(s * 1.75 - 0.62, s * 1.75 + 0.62, 0.45, 0.95, 0.005, amber);
    put(g, tube(Array.from({ length: 15 }, (_, i) => f(s * 0.92, 0.97 - i / 14 * 0.6, 0.004)), 0.006, 40), stitch);
  }
  put(g, tube(Array.from({ length: 25 }, (_, i) => f(-0.92 + i / 24 * 1.84, 0.37, 0.004)), 0.006, 60), stitch);
  const brim = (u, v, d = 0) => { const t = (u - 0.5) * 2, e = Math.sqrt(Math.max(0, 1 - t * t)), x = t * 0.74 * (1 - 0.05 * v); return [x, 0.51 + d - 0.07 * (x / 0.74) ** 2 - 0.09 * v * e, 0.12 + (0.04 + 0.42 * e ** 0.7) * v]; };
  put(g, sheet((u, v) => brim(u, v, 0.016), 56, 10), cream); put(g, sheet((u, v) => brim(u, v), 56, 10), amber);
  put(g, tube(Array.from({ length: 49 }, (_, i) => brim(i / 48, 1, 0.008)), 0.015, 120), amber);
  put(g, new THREE.SphereGeometry(0.028, 16, 10).scale(1, 0.5, 1), amber, 0, 0.745, 0);
  front(g, f, 0.6, 0.47, 0.73, 0.008, std(0xffffff, 0.6, 0, { ...both, map: label(512, 150, (k, w, h) => { k.fillStyle = '#1b1c1f'; k.fillRect(0, 0, w, h); k.fillStyle = '#f3f1ea'; k.font = 'italic 600 68px Arial'; k.textAlign = 'center'; k.fillText('ciele athletics', w / 2, 97); }) }));
  return g;
}

// April: an ABUS GameChanger, strapped on, with race glasses parked on the front.
function aeroHelmet() {
  const g = new THREE.Group(), slate = std(0x4f6076, 0.32, 0.15, both), pale = std(0xa9b8c6, 0.28, 0.2, both), black = std(0x14161a, 0.7, 0, both), f = shell(0.7, 0.86, 0.0, 0.66), patch = patcher(g, f);
  put(g, sheet((u, v) => f(u * 2 * PI, v), 128, 44, true), slate);
  put(g, tube(ring(f, 1, 0.003), 0.014, 180), black);
  // the pale upper shell, from the brow to the tail
  const over = (w, o) => put(g, sheet((u, v) => { const z = 0.1 - v * 0.86, x = (u - 0.5) * 2 * w * (1 - 0.25 * v), L = z > 0 ? FRONT : 0.86, e = 1 / 0.6, r = (Math.abs(x / W) ** (2 * e) + Math.abs(z / L) ** (2 * e)) ** (0.5 / e * 1), a = Math.atan2(Math.sign(x) * Math.abs(x / W) ** e, Math.sign(z) * Math.abs(z / L) ** e); return [x, f(a, Math.asin(Math.min(1, r ** (1 / 0.72))) / (PI / 2))[1] + o, z]; }, 28, 44), o > 0.015 ? pale : black);
  over(0.44, 0.012); over(0.41, 0.026);
  for (const s of [-1, 1]) {
    patch(s * 1.45 - 0.4, s * 1.45 + 0.4, 0.55, 0.82, 0.006, black, 0.3);
    for (let i = -2; i <= 2; i++) put(g, tube([f(s * 1.45 + i * 0.11, 0.56, 0.012), f(s * 1.45 + i * 0.13, 0.69, 0.012), f(s * 1.45 + i * 0.15, 0.81, 0.012)], 0.005, 8), slate);
    patch(s * 2.3 - 0.27, s * 2.3 + 0.27, 0.62, 0.8, 0.008, std(0xffffff, 0.5, 0, { ...both, transparent: true, map: label(256, 96, (k, w, h) => { k.fillStyle = '#c8e02a'; k.beginPath(); k.roundRect(4, 6, w - 8, h - 12, 42); k.fill(); k.fillStyle = '#23303f'; k.beginPath(); k.roundRect(14, 16, w - 28, h - 32, 32); k.fill(); k.fillStyle = '#c8e02a'; k.font = '900 50px Arial'; k.textAlign = 'center'; k.fillText('ABUS', w / 2, 66); }) })).castShadow = false;
  }
  patch(-0.95, 0.95, 0.6, 0.84, 0.04, std(0xff7a2a, 0.12, 0.75, { ...both, emissive: 0x7a1f4a, emissiveIntensity: 0.5 }), -0.06);
  put(g, tube(Array.from({ length: 21 }, (_, i) => f(-1.02 + i * 0.102, 0.595, 0.043)), 0.011, 60), std(0xf4f4f2, 0.4));
  strap(g, black, std(0xc8e02a, 0.5), 0.07); return g;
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
  '2027-02': { name: 'Hockey helmet', make: hockeyHelmet, on: 'head', hang: { size: 0.12 } },
  '2027-03': { name: 'Ciele running cap', make: runningCap, on: 'head', hang: { size: 0.125 } },
  '2027-04': { name: 'ABUS GameChanger helmet', make: aeroHelmet, on: 'head', hang: { size: 0.12 } },
};
