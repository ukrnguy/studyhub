// Torque's hats from February 2027 on: work gear from the places an inspection robot could have been posted to.
// Drawn in hat units (his left camera is about 0.76 wide), worn on that camera and later hung on the pegboard, both in torque.js.
// Nothing here may reach in front of a lens: over the hood (z above 0.3) stay above y 0.12, or below y -0.6.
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

// February: a welding mask, flipped up out of the way.
function weldingMask() {
  const g = new THREE.Group(), shell = std(0x2f6486, 0.42, 0.1, { side: THREE.DoubleSide }), black = std(0x17191d, 0.6, 0.1), steel = std(0xb9bec5, 0.35, 0.8);
  put(g, new THREE.CylinderGeometry(0.35, 0.36, 0.07, 48, 1, true).scale(1, 1, 0.92), std(0x24262b, 0.8, 0, { side: THREE.DoubleSide }), 0, 0.05, -0.02);
  const m = new THREE.Group(); m.position.set(0, 0.07, -0.04); m.rotation.x = -0.8; m.scale.set(0.95, 0.84, 0.84); g.add(m);
  // the shield: wraps round the sides, narrows to the chin, leans back over the brow
  const at = (u, v, out = 0) => {
    const a = (u - 0.5) * PI * 1.08, y = 0.36 - v * 0.62, chin = Math.max(0, v - 0.55) / 0.45, brow = Math.max(0, 0.3 - v) / 0.3;
    const x = 0.385 * (1 - 0.3 * chin * chin - 0.1 * brow * brow) + out, z = 0.5 * (1 - 0.16 * chin * chin - 0.34 * brow * brow) + out, s = Math.sin(a), c = Math.cos(a);
    return [Math.sign(s) * Math.abs(s) ** 0.8 * x, y, Math.sign(c) * Math.abs(c) ** 0.8 * z];
  };
  put(m, sheet((u, v) => at(u, v), 56, 28), shell);
  const rim = []; for (let i = 0; i <= 24; i++) rim.push(at(i / 24, 1)); for (let i = 1; i <= 10; i++) rim.push(at(1, 1 - i / 10)); for (let i = 1; i <= 24; i++) rim.push(at(1 - i / 24, 0)); for (let i = 1; i <= 10; i++) rim.push(at(0, i / 10));
  put(m, tube(rim, 0.012, 160), black);
  put(m, bar(0.46, 0.25, 0.08, 0.03), black, 0, 0.06, 0.49);
  put(m, bar(0.36, 0.15, 0.02, 0.008), std(0x3f8f5a, 0.08, 0.55, { emissive: 0x0f3a20, emissiveIntensity: 0.6 }), 0, 0.06, 0.528);
  for (const x of [-0.2, 0.2]) put(m, new THREE.CylinderGeometry(0.012, 0.012, 0.01, 6).rotateX(PI / 2), steel, x, 0.06, 0.533);
  for (const s of [-1, 1]) { put(g, side(0.075, 0.075, 0.04), black, s * 0.375, 0.07, -0.04); put(g, side(0.03, 0.03, 0.05, 6), steel, s * 0.38, 0.07, -0.04); }
  return g;
}

// March: a hard hat, with his unit number on the front.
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

// April: a launch controller's headset, one ear only, the way they are worn on console. The arm of the mic passes under his lens.
function headset() {
  const g = new THREE.Group(), green = std(0x5f8a63, 0.45), black = std(0x1a1b1f, 0.8), steel = std(0xc2c7ce, 0.3, 0.85);
  const arc = (r, a0, a1) => Array.from({ length: 15 }, (_, i) => { const a = a0 + (a1 - a0) * i / 14; return [Math.cos(a) * r * 1.16, -0.2 + Math.sin(a) * r * 0.98, -0.03]; });
  for (const z of [-0.035, 0.035]) put(g, tube(arc(0.385, PI * 0.24, PI * 1.0), 0.014, 60), steel, 0, 0, z);   // twin spring wires over the top
  const pad = arc(0.385, PI * 0.22, PI * 0.72); for (const p of [pad[0], pad[14]]) put(g, new THREE.SphereGeometry(0.05, 14, 10).scale(1, 1, 1.5), black, ...p);
  put(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pad.map((p) => new THREE.Vector3(...p))), 40, 0.05, 14).translate(0, 0, 0.03).scale(1, 1, 1.5).translate(0, 0, -0.03), black);
  const cup = new THREE.Group(); cup.position.set(-0.45, -0.24, -0.03); g.add(cup);
  put(cup, side(0.19, 0.2, 0.08), black, 0.02); put(cup, side(0.135, 0.18, 0.07), green, -0.05); put(cup, side(0.13, 0.135, 0.012), green, -0.09); put(cup, side(0.05, 0.05, 0.02), black, -0.1);
  put(cup, bar(0.03, 0.1, 0.09, 0.012), steel, 0.0, 0.2, 0);
  put(cup, side(0.045, 0.045, 0.04), black, -0.1, -0.1, 0.09);
  put(g, tube([[-0.55, -0.34, 0.06], [-0.55, -0.44, 0.25], [-0.5, -0.58, 0.45], [-0.36, -0.68, 0.56], [-0.2, -0.71, 0.58]], 0.013), steel);
  put(g, new THREE.CapsuleGeometry(0.042, 0.07, 8, 18).rotateZ(PI / 2), black, -0.15, -0.71, 0.58);
  return g;
}


const both = { side: THREE.DoubleSide };
function label(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

function aeroHelmet() {
  const g = new THREE.Group(), slate = std(0x4f6076, 0.32, 0.15, both), pale = std(0xa9b8c6, 0.28, 0.2, both), black = std(0x14161a, 0.7, 0, both); g.position.set(0, 0.03, 0); g.rotation.x = -0.06;
  const shell = (a, q, out = 0) => {   // a teardrop, cut off square at the tail
    const p = q * PI / 2, r = Math.sin(p) ** 0.8, c = Math.cos(a), x = Math.sin(a) * r * (0.375 - 0.05 * Math.max(0, -c)), z = Math.max(-0.56, c * r * (c > 0 ? 0.44 : 0.66)), k = 1 + out / 0.4;
    return [x * k, 0.04 + 0.12 * Math.max(0, -c) * r * (1 - q) + 0.33 * Math.cos(p) ** 0.85 * k - 0.06 * q * Math.max(0, -c), z * k];
  };
  const patch = (a0, a1, q0, q1, out, mat, taper = 0) => put(g, sheet((u, v) => { const m = (a0 + a1) / 2, h = (a1 - a0) / 2 * (1 - taper * (1 - v)); return shell(m + (u - 0.5) * 2 * h, q0 + (q1 - q0) * v, out); }, 28, 14), mat);
  put(g, sheet((u, v) => shell(u * 2 * PI, v), 120, 40, true), slate);
  put(g, tube(Array.from({ length: 61 }, (_, i) => shell(i / 60 * 2 * PI, 1, 0.003)), 0.014, 160), black);
  // the pale upper shell floats over the lower one, wide in front and running back to the tail
  const top = (u, v, o) => { const z = 0.31 - v * 0.84, w = 0.21 + 0.05 * Math.sin(v * PI) - 0.05 * v, x = (u - 0.5) * 2 * w; const c = z > 0 ? 0.44 : 0.66, r = Math.min(0.999, Math.hypot(x / 0.36, z / c)), q = Math.asin(Math.min(1, r ** 1.25)) / (PI / 2); const y = shell(Math.atan2(x / 0.36, z / c), q)[1]; return [x, y + o, z]; };
  put(g, sheet((u, v) => top(u * 1.0, v, 0.012), 24, 40), black); put(g, sheet((u, v) => top(0.06 + u * 0.88, 0.02 + v * 0.95, 0.026), 24, 40), pale);
  for (const s of [-1, 1]) {
    patch(s * 1.4 - 0.4, s * 1.4 + 0.4, 0.56, 0.84, 0.006, black, 0.35);
    for (let i = -2; i <= 2; i++) put(g, tube([shell(s * 1.4 + i * 0.13, 0.58, 0.012), shell(s * 1.4 + i * 0.15, 0.68, 0.012), shell(s * 1.4 + i * 0.16, 0.82, 0.012)], 0.005, 8), slate);
    patch(s * 2.12 - 0.27, s * 2.12 + 0.27, 0.62, 0.8, 0.008, std(0xffffff, 0.5, 0, { ...both, transparent: true, map: label(256, 96, (k, w, h) => { k.fillStyle = '#c8e02a'; k.beginPath(); k.roundRect(4, 6, w - 8, h - 12, 42); k.fill(); k.fillStyle = '#23303f'; k.beginPath(); k.roundRect(14, 16, w - 28, h - 32, 32); k.fill(); k.fillStyle = '#c8e02a'; k.font = '900 50px Arial'; k.textAlign = 'center'; k.fillText('ABUS', w / 2, 66); }) })).castShadow = false;
  }
  // race glasses parked on the front
  patch(-0.78, 0.78, 0.6, 0.86, 0.045, std(0xff7a2a, 0.12, 0.75, { ...both, emissive: 0x7a1f4a, emissiveIntensity: 0.5 }), -0.08);
  put(g, tube(Array.from({ length: 21 }, (_, i) => shell(-0.86 + i * 0.086, 0.59, 0.05)), 0.012, 60), std(0xf4f4f2, 0.4));
  return g;
}

function runningCap() {
  const g = new THREE.Group(), rust = std(0xb75a2b, 0.85, 0, both), amber = std(0xe8912f, 0.8, 0, both), cream = std(0xe9dfca, 0.9, 0, both), stitch = std(0x8f4420, 0.9); g.position.set(0, 0.03, -0.03); g.rotation.x = -0.12;
  const crown = (a, q, out = 0) => { const p = q * PI / 2, r = Math.sin(p) ** 0.62, k = 1 + out / 0.38; return [Math.sin(a) * r * 0.37 * k, 0.03 + 0.33 * Math.cos(p) ** 0.72 * k, Math.cos(a) * r * 0.39 * k]; };
  put(g, sheet((u, v) => crown(u * 2 * PI, v), 96, 36, true), rust);
  for (const s of [-1, 1]) {
    put(g, sheet((u, v) => crown(s * (0.95 + u * 1.15), 0.42 + v * 0.56, 0.005), 24, 14), amber);
    put(g, tube(Array.from({ length: 15 }, (_, i) => crown(s * 0.84, 1 - i / 14 * 0.72, 0.004)), 0.006, 40), stitch);
  }
  put(g, tube(Array.from({ length: 25 }, (_, i) => crown(-0.84 + i / 24 * 1.68, 0.3, 0.004)), 0.006, 60), stitch);
  const brim = (u, v, y = 0) => { const a = (u - 0.5) * 2.3, [x, h, z] = crown(a, 1), w = 0.27 * Math.cos(a / 2.3 * PI) ** 0.55 * v; return [x + Math.sin(a) * w * 0.55, h + 0.012 + y - 0.05 * v * (x / 0.37) ** 2 - 0.02 * v, z + w]; };
  put(g, sheet((u, v) => brim(u, v), 48, 10), cream); put(g, sheet((u, v) => brim(u, v, -0.014), 48, 10), amber);
  put(g, tube(Array.from({ length: 41 }, (_, i) => brim(i / 40, 1, -0.007)), 0.017, 100), amber);
  put(g, new THREE.SphereGeometry(0.03, 16, 10).scale(1, 0.5, 1), amber, 0, 0.365, 0);
  put(g, sheet((u, v) => crown((u - 0.5) * 1.0, 0.5 + v * 0.27, 0.008), 20, 8), std(0xffffff, 0.6, 0, { ...both, map: label(512, 160, (k, w, h) => { k.fillStyle = '#1b1c1f'; k.fillRect(0, 0, w, h); k.fillStyle = '#f3f1ea'; k.font = 'italic 600 66px Arial'; k.textAlign = 'center'; k.fillText('ciele athletics', w / 2, 102); }) })).castShadow = false;
  return g;
}

function propellerHat() {
  const g = new THREE.Group(), C = [0xe5342b, 0xffc928, 0x2f7fe0, 0x37ad4e]; g.position.set(0, 0.03, -0.02); g.rotation.x = -0.1;
  const dome = (a, q, k = 1) => { const p = q * PI / 2, r = Math.sin(p) ** 0.85; return [Math.sin(a) * r * 0.36 * k, 0.03 + 0.31 * Math.cos(p) * k, Math.cos(a) * r * 0.37 * k]; };
  for (let i = 0; i < 8; i++) put(g, sheet((u, v) => dome((i + u - 0.5) * PI / 4, v), 14, 26), std(C[i % 4], 0.7, 0, both));
  put(g, new THREE.TorusGeometry(0.36, 0.022, 10, 60).rotateX(PI / 2), std(0x2f7fe0, 0.7), 0, 0.035, 0.005);
  put(g, sheet((u, v) => { const a = (u - 0.5) * 1.9, [x, y, z] = dome(a, 1), w = 0.2 * Math.cos(a / 1.9 * PI) ** 0.55 * v; return [x + Math.sin(a) * w * 0.5, y + 0.015 - 0.03 * v, z + w]; }, 40, 8), std(0xe5342b, 0.6, 0, both));
  put(g, new THREE.CylinderGeometry(0.016, 0.022, 0.13, 16), std(0xffc928, 0.5), 0, 0.39, 0);
  const spin = new THREE.Group(); spin.position.y = 0.455; spin.name = 'spin'; g.add(spin); put(spin, new THREE.SphereGeometry(0.036, 18, 14), std(0xe5342b, 0.35));
  for (const s of [-1, 1]) { const b = put(spin, new THREE.SphereGeometry(0.15, 24, 12).scale(1, 0.09, 0.4), std(s < 0 ? 0xffc928 : 0x37ad4e, 0.4), s * 0.17, 0, 0); b.rotation.x = s * 0.45; }
  return g;
}
function lollipop() {
  const g = new THREE.Group(); put(g, new THREE.CylinderGeometry(0.0035, 0.0035, 0.13, 10).rotateX(PI / 2), std(0xf3f0e8, 0.7), 0, 0, 0.035);
  const map = label(256, 256, (k) => { const c = ['#e5342b', '#ff9a2e', '#ffd93b', '#45b64f', '#2f7fe0', '#9a4fd0']; k.fillStyle = '#fff'; k.fillRect(0, 0, 256, 256); k.lineWidth = 15; k.translate(128, 128); for (let j = 0; j < 6; j++) { k.strokeStyle = c[j]; k.beginPath(); for (let i = 0; i <= 80; i++) { const t = i / 80, a = t * 7 + j * PI / 3; k.lineTo(Math.cos(a) * t * 135, Math.sin(a) * t * 135); } k.stroke(); } });
  put(g, new THREE.CylinderGeometry(0.052, 0.052, 0.016, 48), [std(0xff9a2e, 0.25), std(0xffffff, 0.2, 0, { map }), std(0xffffff, 0.2, 0, { map })], 0, 0, 0.14); return g;
}

function trafficCone() {
  const g = new THREE.Group(), orange = std(0xff5a14, 0.55), white = std(0xf4f3ee, 0.35, 0, { emissive: 0x333330, emissiveIntensity: 0.4 }); g.position.set(0, 0.08, -0.03); g.rotation.set(-0.06, 0.25, 0.05);
  put(g, bar(0.66, 0.05, 0.66, 0.03), orange, 0, 0.02, 0);
  const R = (y) => 0.235 - y * 0.36, seg = (y0, y1, m, o = 0) => put(g, new THREE.CylinderGeometry(R(y1) + o, R(y0) + o, y1 - y0, 48), m, 0, 0.04 + (y0 + y1) / 2, 0);
  seg(0, 0.52, orange); seg(0.13, 0.25, white, 0.004); seg(0.33, 0.41, white, 0.004); put(g, new THREE.TorusGeometry(0.05, 0.012, 10, 32).rotateX(PI / 2), orange, 0, 0.56, 0);
  return g;
}

function bunnyBeanie() {
  const g = new THREE.Group(), wool = std(0xf0a3bd, 0.95, 0, both), light = std(0xfbe6ea, 0.95, 0, both); g.position.set(0, 0.02, -0.03); g.rotation.x = -0.1;
  const knit = (u, v, f) => { const [x, y, z] = f(u, v), k = 1 + 0.03 * Math.abs(Math.sin(u * PI * 26)) + 0.012 * Math.sin(v * 70); return [x * k, y, z * k]; };
  put(g, sheet((u, v) => knit(u, v, (a, q) => { const p = q * PI / 2, r = Math.sin(p) ** 0.75; return [Math.sin(a * 2 * PI) * r * 0.36, 0.05 + 0.34 * Math.cos(p) ** 0.9, Math.cos(a * 2 * PI) * r * 0.37]; }), 208, 50, true), wool);
  put(g, sheet((u, v) => { const t = v * 2 * PI, a = u * 2 * PI, k = 1 + 0.025 * Math.abs(Math.sin(u * PI * 30)); return [Math.sin(a) * (0.365 + 0.035 * Math.cos(t)) * k, 0.07 + 0.075 * Math.sin(t), Math.cos(a) * (0.375 + 0.035 * Math.cos(t)) * k]; }, 240, 16, true), wool);
  const ear = (pts) => {   // a flat, soft tube with a pale inside
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), at = (t, a, w0, d) => { const p = c.getPoint(t), n = c.getTangent(t), w = w0 * Math.sin(Math.min(0.9999, 0.18 + t * 0.82) * PI) ** 0.6; return [p.x - n.y * Math.cos(a) * w, p.y + n.x * Math.cos(a) * w, p.z + Math.sin(a) * w * 0.32 + d]; };
    put(g, sheet((u, v) => at(v, u * 2 * PI, 0.1, 0), 28, 40, true), wool); put(g, sheet((u, v) => at(0.1 + v * 0.8, u * 2 * PI, 0.055, 0.02), 24, 30, true), light);
  };
  ear([[-0.15, 0.32, 0], [-0.24, 0.5, 0], [-0.42, 0.52, 0.02], [-0.54, 0.34, 0.04], [-0.57, 0.08, 0.05]]); ear([[0.13, 0.33, 0], [0.16, 0.44, 0], [0.19, 0.56, 0], [0.21, 0.68, 0]]);
  return g;
}

function rubberDuck() {
  const g = new THREE.Group(), yellow = std(0xffcf1f, 0.28), beak = std(0xff7a1a, 0.35), black = std(0x111114, 0.15); g.position.set(0, 0.07, 0); g.rotation.y = 0.25; g.scale.setScalar(0.9);
  put(g, new THREE.SphereGeometry(0.25, 40, 28).scale(1, 0.62, 1.2), yellow, 0, 0.13, -0.05); const tail = put(g, new THREE.ConeGeometry(0.1, 0.2, 28), yellow, 0, 0.23, -0.33); tail.rotation.x = -0.75;
  for (const s of [-1, 1]) { const w = put(g, new THREE.SphereGeometry(0.14, 28, 18).scale(0.35, 0.55, 1), yellow, s * 0.23, 0.16, -0.08); w.rotation.x = 0.25; }
  put(g, new THREE.SphereGeometry(0.165, 40, 28), yellow, 0, 0.36, 0.1); put(g, new THREE.SphereGeometry(0.075, 28, 16).scale(1, 0.32, 0.95), beak, 0, 0.335, 0.27); put(g, new THREE.SphereGeometry(0.06, 24, 14).scale(1, 0.25, 0.8), beak, 0, 0.312, 0.26);
  for (const s of [-1, 1]) { put(g, new THREE.SphereGeometry(0.026, 20, 14), black, s * 0.075, 0.395, 0.24); put(g, new THREE.SphereGeometry(0.008, 10, 8), std(0xffffff, 0.2, 0, { emissive: 0xffffff }), s * 0.075 + 0.008, 0.406, 0.263); }
  const h = hardHat(); h.scale.setScalar(0.44); h.position.set(0, 0.45, 0.09); g.add(h); return g;
}
export const DRAFTS = { aeroHelmet, runningCap, propellerHat, trafficCone, bunnyBeanie, rubberDuck, lollipop };

// hang: how it sits on its hook, when straight on at the usual size does not suit it.
export const HATS = {
  '2027-02': { name: 'Welding mask', make: weldingMask },
  '2027-03': { name: 'Hard hat', make: hardHat, hang: { size: 0.25 } },
  '2027-04': { name: 'Launch control headset', make: headset, hang: { size: 0.23, turn: 0.95, up: 0.09 } },
};
