// Torque's body: an inspection robot for small parts, built for a laptop line and shipped to Vlad by mistake.
// Two inspection cameras (his eyes) with a frosted ring light each, folded-metal hoods that work as eyebrows, a flip-down
// loupe, a padded gripper, a torque driver, an anti-static cord, one wheel. This file builds him and bends him into a pose
// (applyPose); torque.js decides what he does. Wear (0 to 1) is paint worn off over the term, in WEAR_STEPS steps (about one a week).
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
const PI = Math.PI, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
const rbox = (w, h, d, m, r) => mesh(new RoundedBoxGeometry(w, h, d, 4, r), m);
const cyl = (r1, r2, h, m, n = 40) => mesh(new THREE.CylinderGeometry(r1, r2, h, n), m);
const zc = (r1, r2, h, m, n) => { const o = cyl(r1, r2, h, m, n); o.rotation.x = PI / 2; return o; };   // axis along z, r1 faces front
const xc = (r1, r2, h, m, n) => { const o = cyl(r1, r2, h, m, n); o.rotation.z = PI / 2; return o; };
const tex = (w, h, f, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function smooth(g, deg = 42) {   // average normals across gentle edges, keep real corners sharp
  const p = g.attributes.position, n = g.attributes.normal, m = new Map(), c = Math.cos(deg * PI / 180), k = (i) => `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`, N = [];
  for (let i = 0; i < p.count; i++) { N.push(new THREE.Vector3().fromBufferAttribute(n, i)); const q = k(i); m.has(q) ? m.get(q).push(i) : m.set(q, [i]); }
  for (const ids of m.values()) for (const i of ids) { const v = new THREE.Vector3(); for (const j of ids) if (N[i].dot(N[j]) > c) v.add(N[j]); v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g;
}
function soft(w, h, r, d, m, bev = 0.01, top = 1) {
  const a = w / 2, t = a * top, b = h / 2, P = [[-a, -b], [a, -b], [t, b], [-t, b]].map((p) => new THREE.Vector2(...p)), s = new THREE.Shape();
  P.forEach((v, i) => { const A = P[(i + 3) % 4].clone().sub(v).normalize().multiplyScalar(r).add(v), C = P[(i + 1) % 4].clone().sub(v).normalize().multiplyScalar(r).add(v); i ? s.lineTo(A.x, A.y) : s.moveTo(A.x, A.y); s.quadraticCurveTo(v.x, v.y, C.x, C.y); }); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 6, curveSegments: 14 }); g.translate(0, 0, -d / 2); return mesh(smooth(g), m);
}
function torx(m, dk, r = 0.0085) { const g = new THREE.Group(); g.add(zc(r, r, 0.005, m, 24)); const s = new THREE.Shape(); for (let i = 0; i <= 48; i++) { const a = i / 48 * 2 * PI, q = r * (0.5 + 0.13 * Math.cos(6 * a)); i ? s.lineTo(Math.cos(a) * q, Math.sin(a) * q) : s.moveTo(Math.cos(a) * q, Math.sin(a) * q); } const h = new THREE.Mesh(new THREE.ShapeGeometry(s), dk); h.position.z = 0.0028; g.add(h); return g; }
// Parts that never move against each other become one mesh per material, so he costs a few dozen draw calls instead of hundreds.
export function fuse(root, keep = []) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), by = new Map(), gone = [];
  (function walk(o) {
    if (keep.includes(o)) return;
    if (o.isMesh && o !== root) { const k = o.material.uuid + o.castShadow; if (!by.has(k)) by.set(k, []); by.get(k).push(o); gone.push(o); }
    o.children.forEach(walk);
  })(root);
  for (const list of by.values()) {
    const parts = list.map((o) => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); return g.applyMatrix4(inv.clone().multiply(o.matrixWorld)); });
    const n = parts.reduce((t, g) => t + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = new Float32Array(n * size); let at0 = 0; for (const g of parts) { a.set(g.attributes[name].array, at0); at0 += g.attributes[name].count * size; } out.setAttribute(name, new THREE.BufferAttribute(a, size)); }
    const m = mesh(out, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; root.add(m);
    parts.forEach((g) => g.dispose());
  }
  gone.forEach((o) => { o.removeFromParent(); o.geometry.dispose(); });
}
export const WEAR_STEPS = 16;
// Worn paint for a plate of w x h: chips along the edges where hands and benches hit it, scratches across it, grime low down.
// The plate's own x/y are its texture coordinates, so the chips sit on the real edge.
function worn(col, w, h, wear, seed, T, tones = ['#d9d4ca', '#8b9097']) {
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.52, metalness: 0.05, bumpMap: T.cast, bumpScale: 0.35 });
  if (!wear) return m;
  wear **= 0.85;
  const N = 1024, U = 0.24, px = (v) => (v / U + 0.5) * N, base = '#' + new THREE.Color(col).getHexString(THREE.SRGBColorSpace);
  // Every mark has its own random numbers, so a new step adds marks and leaves the old ones where they are.
  let R = rnd(seed); const marks = (kind, most, draw) => { for (let i = 0; i < Math.round(most * wear); i++) { R = rnd(seed * 7919 + kind * 104729 + i * 1299 + 1); R(); R(); draw(i); } };
  const blot = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); for (let k = 0; k < 11; k++) { const a = k / 11 * 2 * PI, q = r * (0.45 + R() * 0.75); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
  const t = tex(N, N, (g) => {
    g.translate(0, N); g.scale(1, -1);                                   // y up, like the plate
    g.fillStyle = base; g.fillRect(0, 0, N, N);
    const L = px(-w / 2), Rt = px(w / 2), B = px(-h / 2), Tp = px(h / 2);
    marks(1, 26, () => { g.globalAlpha = 0.05 + R() * 0.07; blot(g, L + R() * (Rt - L), B + R() * (Tp - B), 40 + R() * 90, R() > 0.5 ? '#fff' : '#3a2415'); });   // uneven fade
    const gr = g.createLinearGradient(0, B - 20, 0, B + (Tp - B) * 0.6); gr.addColorStop(0, `rgba(48,32,20,${0.55 * wear})`); gr.addColorStop(1, 'rgba(48,32,20,0)'); g.globalAlpha = 1; g.fillStyle = gr; g.fillRect(0, 0, N, N);
    const scratch = (kind, n, lw, len) => marks(kind, n, () => { g.save(); g.translate(L + R() * (Rt - L), B + R() * (Tp - B)); g.rotate((R() - 0.5) * 1.5 + (R() > 0.8 ? 1.4 : 0)); const l = len * (0.4 + R()); g.lineCap = 'round'; g.globalAlpha = 0.35; g.strokeStyle = '#2a1a10'; g.lineWidth = lw * 1.7; g.beginPath(); g.moveTo(0, -lw * 0.7); g.quadraticCurveTo(l / 2, 6 * (R() - 0.5) - lw * 0.7, l, -lw * 0.7); g.stroke(); g.globalAlpha = 0.6 + R() * 0.4; g.strokeStyle = tones[0]; g.lineWidth = lw * (0.6 + R() * 0.8); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l / 2, 6 * (R() - 0.5), l, 0); g.stroke(); g.restore(); });
    scratch(2, 30, 5, 110); scratch(3, 11, 11, 230);
    const chip = (x, y, r) => { g.globalAlpha = 1; blot(g, x, y, r * 1.25, '#5d4433'); blot(g, x, y, r, tones[0]); if (r > 11) blot(g, x + 2, y + 2, r * 0.6, tones[1]); };
    marks(4, 95, () => { const e = R(), k = R(), corner = R() < 0.5, u = corner ? (R() < 0.5 ? R() * 0.16 : 1 - R() * 0.16) : k, r = (corner ? 14 : 8) + R() * R() * 46 * (0.45 + wear * 0.55); if (e < 0.35) chip(L + u * (Rt - L), B, r); else if (e < 0.5) chip(L + u * (Rt - L), Tp, r * 0.8); else chip(e < 0.75 ? L : Rt, B + u * (Tp - B), r); });
    marks(5, 16, () => chip(L + R() * (Rt - L), B + R() * (Tp - B), 7 + R() * 17));
    g.globalAlpha = 1;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / U, 1 / U); t.offset.set(0.5, 0.5);
  m.map = t; m.color.set(0xffffff); m.roughness = 0.6; return m;
}
// A shutter: the part of a disc above (or below) a line, redrawn in place as it opens and closes.
const FAN = 28;
function fan(mat) {
  const g = new THREE.BufferGeometry(), n = FAN + 1, ix = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const nm = new Float32Array(n * 3); for (let i = 0; i < n; i++) nm[i * 3 + 2] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  for (let i = 1; i < FAN; i++) ix.push(0, i, i + 1); g.setIndex(ix);
  const m = mesh(g, mat); m.castShadow = false; m.frustumCulled = false; return m;
}
function shut(m, h, up) {   // h: the line's height, in lens radii
  const a = Math.asin(clamp(h, -0.999, 0.999)), from = up ? a : PI - a, to = up ? PI - a : 2 * PI + a, p = m.geometry.attributes.position, r = LR + 0.001;
  for (let i = 0; i <= FAN; i++) { const q = from + (to - from) * i / FAN; p.setXYZ(i, Math.cos(q) * r, Math.sin(q) * r, 0); } p.needsUpdate = true;
}
let TX;
function textures() {
  const R = rnd(5), noise = (streak) => { const t = tex(256, 256, (g) => { g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < (streak ? 1500 : 9000); i++) { const v = 100 + R() * 56 | 0; g.fillStyle = `rgb(${v},${v},${v})`; streak ? g.fillRect(R() * 256, R() * 256, 40 + R() * 120, 1) : g.fillRect(R() * 256, R() * 256, 1.4, 1.4); } }, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const label = tex(420, 200, (g, w, h) => { g.fillStyle = '#e9e6de'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b1c1f'; const r = rnd(31), n = 14, s = 10.5; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (x === 0 || y === n - 1 || (y === 0 && x % 2 === 0) || (x === n - 1 && y % 2) || (x && y && r() > 0.5)) g.fillRect(20 + x * s, 26 + y * s, s, s); g.font = '700 50px Arial'; g.fillText('T-01', 196, 76); g.font = '600 25px Arial'; g.fillText('INSPECTION', 196, 116); g.fillText('SMALL PARTS', 196, 146); });
  const iris = tex(512, 512, (g) => { g.scale(2, 2); const gr = g.createRadialGradient(128, 128, 70, 128, 128, 126); gr.addColorStop(0, '#08324a'); gr.addColorStop(0.3, '#1c86b4'); gr.addColorStop(0.62, '#58cbee'); gr.addColorStop(0.84, '#1f86b2'); gr.addColorStop(1, 'rgba(6,30,46,0)'); g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    g.globalCompositeOperation = 'source-atop'; const up = g.createLinearGradient(0, 10, 0, 130); up.addColorStop(0, 'rgba(2,14,24,.75)'); up.addColorStop(1, 'rgba(2,14,24,0)'); g.fillStyle = up; g.fillRect(0, 0, 256, 256); const lo = g.createLinearGradient(0, 130, 0, 250); lo.addColorStop(0, 'rgba(190,246,255,0)'); lo.addColorStop(1, 'rgba(190,246,255,.6)'); g.fillStyle = lo; g.fillRect(0, 0, 256, 256);
    const pu = g.createRadialGradient(128, 128, 66, 128, 128, 90); pu.addColorStop(0, '#02090f'); pu.addColorStop(0.7, '#030f18'); pu.addColorStop(1, 'rgba(3,15,24,0)'); g.fillStyle = pu; g.beginPath(); g.arc(128, 128, 90, 0, 7); g.fill(); });
  return { cast: noise(false), brush: noise(true), label, iris };
}
const HY = 0.304, LR = 0.059;
export function buildBot(wear = 0) {
  const T = TX ??= textures(), std = (color, roughness = 0.5, metalness = 0, x = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...x });
  const M = { shell: worn(0xe4e1d9, 0.218, 0.198, wear, 11, T, ['#a3a29c', '#5f656c']), pod: worn(0xe4e1d9, 0.19, 0.176, wear, 29, T, ['#a3a29c', '#5f656c']), cover: worn(0xe8691f, 0.176, 0.152, wear, 77, T), orange: worn(0xe8691f, 0.16, 0.16, wear, 53, T), dark: std(0x2b2d32, 0.6, 0.35), black: std(0x131417, 0.55, 0.2), steel: std(0xc4c9d0, 0.3, 0.9, { roughnessMap: T.brush, bumpMap: T.brush, bumpScale: 0.3 }), alu: std(0x9a9fa6, 0.42, 0.75, { bumpMap: T.brush, bumpScale: 0.3 }), brass: std(0xc9973f, 0.35, 0.85), tire: std(wear ? new THREE.Color(0x1d1d20).lerp(new THREE.Color(0x4a443d), wear * 0.55) : 0x1d1d20, 0.95), hole: new THREE.MeshBasicMaterial({ color: 0x0c0d0f }) };
  const root = new THREE.Group();
  // ---- wheel: hub motor, knobbed tire, and the chainring that is the app's mark
  const wheel = at(new THREE.Group(), 0, 0.15, 0); root.add(wheel);
  const tire = mesh(new THREE.TorusGeometry(0.108, 0.038, 28, 80), M.tire); tire.rotation.y = PI / 2; tire.scale.z = 1.3; wheel.add(tire);
  for (let k = 0; k < 26; k++) for (const s of [-1, 0, 1]) { const a = (k + (s ? 0.5 : 0)) / 26 * 2 * PI, q = s ? 0.139 : 0.146, n = rbox(s ? 0.017 : 0.03, 0.012 - wear * 0.008, 0.018, M.tire, 0.0025); at(n, s * 0.03, Math.cos(a) * q, Math.sin(a) * q); n.rotation.x = a; wheel.add(n); }
  wheel.add(xc(0.079, 0.079, 0.062, M.alu, 64), xc(0.062, 0.062, 0.078, M.dark, 48));
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape(), n = 16 * 4; for (let i = 0; i <= n; i++) { const a = i / n * 2 * PI, r = (i % 4 === 1 || i % 4 === 2) ? 0.062 : 0.054; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    for (let i = 0; i < 5; i++) { const h = new THREE.Path(), a = i / 5 * 2 * PI; h.absarc(Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0.01, 0, 2 * PI, true); sh.holes.push(h); }
    const c = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.007, bevelEnabled: false }), M.brass); c.rotation.y = s * PI / 2; at(c, s * 0.04, 0, 0); wheel.add(c); wheel.add(at(xc(0.016, 0.016, 0.02, M.steel, 6), s * 0.05, 0, 0));
  }
  const rider = at(new THREE.Group(), 0, 0.15, 0); root.add(rider);
  for (const s of [-1, 1]) {   // machined fork plates with lightening holes
    const sh = new THREE.Shape(); sh.moveTo(-0.022, -0.012); sh.absarc(0, -0.002, 0.024, PI * 1.1, PI * 1.9, false); sh.lineTo(0.034, 0.13); sh.lineTo(0.034, 0.17); sh.lineTo(-0.034, 0.17); sh.lineTo(-0.034, 0.13); sh.closePath();
    for (const [y, r] of [[0.055, 0.011], [0.092, 0.014], [0.135, 0.017]]) { const h = new THREE.Path(); h.absarc(0, y, r, 0, 2 * PI, true); sh.holes.push(h); }
    const f = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 24 }), M.alu); f.rotation.y = PI / 2; at(f, s * 0.071 - 0.004, 0, 0); rider.add(f); rider.add(at(xc(0.013, 0.013, 0.02, M.steel, 6), s * 0.077, 0, 0));
  }
  rider.add(at(rbox(0.168, 0.024, 0.11, M.dark, 0.005), 0, 0.176, 0));
  rider.add(at(cyl(0.074, 0.074, 0.012, M.steel, 64), 0, 0.194, 0), at(cyl(0.06, 0.06, 0.02, M.black, 48), 0, 0.206, 0));   // turntable bearing
  for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI; rider.add(at(cyl(0.004, 0.004, 0.006, M.black, 6), Math.cos(a) * 0.067, 0.201, Math.sin(a) * 0.067)); }
  const upper = at(new THREE.Group(), 0, 0.214, 0); rider.add(upper);
  // ---- body: cast white chassis, orange service cover on Torx screws, readout, rating label
  const B = at(new THREE.Group(), 0, 0.093, 0); upper.add(B);
  B.scale.setScalar(0.9); B.add(soft(0.184, 0.164, 0.04, 0.108, M.shell, 0.017, 1.08));
  B.add(at(rbox(0.13, 0.012, 0.09, M.dark, 0.004), 0, -0.099, 0));
  const cover = at(soft(0.166, 0.142, 0.034, 0.008, M.cover, 0.005, 1.07), 0, 0.0, 0.074); B.add(cover);
  for (const [x, y] of [[-0.074, 0.056], [0.074, 0.056], [-0.068, -0.056], [0.068, -0.056]]) B.add(at(torx(M.steel, M.hole, 0.008), x, y, 0.084));
  B.add(at(soft(0.1, 0.03, 0.014, 0.004, M.black, 0.003), 0, 0.033, 0.083));
  const cells = [0, 1, 2].map((i) => { const m = rbox(0.024, 0.014, 0.004, std(0x55ff99, 0.3, 0, { emissive: 0x55ff99, emissiveIntensity: 1.1 }), 0.0018); at(m, -0.03 + i * 0.03, 0.033, 0.0885); m.castShadow = false; B.add(m); return m; });
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.084, 0.04), new THREE.MeshStandardMaterial({ map: T.label, roughness: 0.6 })); at(lab, -0.014, -0.026, 0.0842); lab.receiveShadow = true; B.add(lab);
  const snap = at(new THREE.Group(), 0.052, -0.026, 0.083); snap.add(zc(0.013, 0.015, 0.006, M.black, 32), at(zc(0.007, 0.007, 0.006, M.steel, 24), 0, 0, 0.004)); B.add(snap);   // the ground point for his anti-static cord
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const v = rbox(0.004, 0.006, 0.07, M.hole, 0.001); at(v, s * (0.1095 - (4 - i) * 0.0008), -0.072 + i * 0.013, 0); v.castShadow = false; B.add(v); }
  if (wear >= 0.3) {   // a riveted plate where the cover cracked
    const p = at(new THREE.Group(), 0.066, -0.057, 0.0865); p.rotation.z = 0.2; B.add(p); p.add(soft(0.05, 0.036, 0.006, 0.003, M.alu, 0.0012));
    for (const x of [-1, 1]) for (const y of [-1, 1]) p.add(at(mesh(new THREE.SphereGeometry(0.0032, 10, 8), M.steel), x * 0.019, y * 0.012, 0.003));
  }
  const back = at(soft(0.15, 0.12, 0.03, 0.01, M.dark, 0.003, 1.05), 0, 0, -0.073); B.add(back); for (let i = 0; i < 6; i++) B.add(at(rbox(0.11, 0.006, 0.004, M.hole, 0.001), 0, -0.038 + i * 0.015, -0.082));
  // ---- arms: joint, link, joint, tool
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = at(new THREE.Group(), s * 0.114, 0.13, 0.004); sh.scale.setScalar(0.92); upper.add(sh);
    sh.add(xc(0.034, 0.034, 0.04, M.dark, 48), at(xc(0.028, 0.028, 0.012, M.orange, 48), s * 0.025, 0, 0), at(xc(0.009, 0.009, 0.008, M.steel, 6), s * 0.032, 0, 0));
    const arm = at(new THREE.Group(), s * 0.012, 0, 0); arm.rotation.order = 'ZXY'; sh.add(arm);
    arm.add(at(rbox(0.026, 0.1, 0.036, M.pod, 0.008), 0, -0.055, 0), at(rbox(0.028, 0.05, 0.012, M.dark, 0.003), 0, -0.055, 0));
    const el = at(new THREE.Group(), 0, -0.106, 0); arm.add(el); el.add(xc(0.022, 0.022, 0.036, M.dark, 40), at(xc(0.013, 0.013, 0.042, M.steel, 32), 0, 0, 0));
    const fore = new THREE.Group(); fore.rotation.order = 'ZXY'; el.add(fore); let hand = at(new THREE.Group(), 0, -0.075, 0);
    fore.add(at(cyl(0.0145, 0.017, 0.05, M.shell, 32), 0, -0.042, 0), at(cyl(0.0185, 0.0185, 0.009, M.dark, 32), 0, -0.068, 0), hand);
    if (s < 0) {   // precision gripper: two thin steel jaws on a slide
      hand.add(at(rbox(0.05, 0.02, 0.028, M.shell, 0.008), 0, -0.004, 0)); for (const f of [-1, 1]) { hand.add(at(rbox(0.009, 0.02, 0.016, M.dark, 0.002), f * 0.014, -0.02, 0)); const j = mesh(new THREE.CapsuleGeometry(0.0085, 0.02, 8, 20), M.dark); at(j, f * 0.0135, -0.04, 0); j.scale.z = 1.25; j.rotation.z = -f * 0.08; hand.add(j); }
      const part = at(new THREE.Group(), 0, -0.07, 0); part.visible = false; hand.add(part); part.add(cyl(0.0125, 0.0125, 0.008, M.brass, 6)); part.add(at(cyl(0.006, 0.006, 0.024, M.brass, 20), 0, -0.014, 0)); hand.userData.part = part;
    } else {        // the torque driver he is named after
      hand.add(at(cyl(0.021, 0.021, 0.03, M.orange, 14), 0, -0.01, 0), at(cyl(0.0225, 0.0225, 0.006, M.dark, 40), 0, -0.027, 0), at(cyl(0.015, 0.011, 0.014, M.alu, 32), 0, -0.037, 0), at(cyl(0.0085, 0.0085, 0.01, M.dark, 24), 0, -0.047, 0)); const bit = at(cyl(0.005, 0.005, 0.04, M.steel, 6), 0, -0.066, 0); hand.add(bit); hand.userData.bit = bit;
      const cup = at(new THREE.Group(), 0, -0.088, 0.012), gold = std(0xffcf5a, 0.25, 0.9, { emissive: 0x8a5a00, emissiveIntensity: 0.25 }); cup.visible = false; cup.rotation.x = PI; hand.add(cup); hand.userData.cup = cup;
      cup.add(at(cyl(0.045, 0.025, 0.06, gold, 20), 0, 0.01, 0), at(cyl(0.008, 0.008, 0.03, gold, 8), 0, -0.035, 0), at(cyl(0.03, 0.03, 0.012, gold, 16), 0, -0.055, 0));
      for (const hx of [-1, 1]) { const hd = mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 12, PI), gold); hd.rotation.z = -hx * PI / 2; at(hd, hx * 0.045, 0.012, 0); cup.add(hd); }
    }
    arms.push({ arm, fore, hand, s });
  }
  // anti-static coil cord from the chest to the gripper wrist
  const cord = mesh(new THREE.BufferGeometry(), std(0x25364a, 0.55)); upper.add(cord);
  // ---- neck: gimbal and cable loom
  const neck = at(new THREE.Group(), 0, -0.032, 0); upper.add(neck); neck.add(at(cyl(0.034, 0.042, 0.02, M.dark, 40), 0, 0.208, 0), at(cyl(0.02, 0.02, 0.06, M.steel, 32), 0, 0.24, 0), at(xc(0.024, 0.024, 0.06, M.dark, 40), 0, 0.268, -0.004));
  for (const [x, c] of [[-0.03, 0x1c1d20], [0.03, 0x1c1d20], [0.0, 0xb8402c]]) neck.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[x, 0.2, -0.045], [x * 1.3, 0.235, -0.075], [x * 1.1, 0.28, -0.07], [x * 0.8, 0.315, -0.045]].map((p) => new THREE.Vector3(...p))), 24, 0.0055, 10), std(c, 0.6)));
  // ---- head: a stereo inspection camera. Two lens units on a rail, each with its own ring light, hood and shutter
  const head = at(new THREE.Group(), 0, HY, 0.022); head.scale.setScalar(1.1); upper.add(head);
  head.add(at(rbox(0.2, 0.03, 0.05, M.alu, 0.005), 0, -0.062, -0.03), at(rbox(0.05, 0.07, 0.08, M.dark, 0.008), 0, -0.01, -0.03));
  const pods = [];
  for (const s of [-1, 1]) {
    const pod = at(new THREE.Group(), s * 0.101, 0, 0); head.add(pod);
    const bx = soft(0.15, 0.136, 0.05, 0.1, M.pod, 0.02); bx.position.z = -0.032; pod.add(bx);
    pod.add(at(soft(0.13, 0.112, 0.036, 0.006, M.dark, 0.003), 0, 0, -0.108)); for (let i = 0; i < 5; i++) pod.add(at(rbox(0.1, 0.006, 0.004, M.hole, 0.001), 0, -0.032 + i * 0.016, -0.114));
    for (const [x, y] of [[s * 0.066, 0.062], [s * 0.066, -0.062]]) pod.add(at(torx(M.steel, M.hole, 0.0052), x, y, 0.036));
    pod.add(at(rbox(0.006, 0.04, 0.07, M.orange, 0.003), s * 0.094, 0, -0.032));
    // lens barrel
    pod.add(at(zc(0.078, 0.08, 0.026, M.dark, 72), 0, 0, 0.05)); for (let i = 0; i < 48; i++) { const a = i / 48 * 2 * PI, k = rbox(0.0035, 0.004, 0.016, M.black, 0.0008); at(k, Math.cos(a) * 0.0795, Math.sin(a) * 0.0795, 0.05); k.rotation.z = a; k.castShadow = false; pod.add(k); }
    pod.add(at(mesh(new THREE.RingGeometry(LR, 0.0785, 72), M.black), 0, 0, 0.0632));
    pod.add(at(mesh(new THREE.TorusGeometry(0.0775, 0.0028, 12, 72), M.steel), 0, 0, 0.063));
    const led = new THREE.MeshStandardMaterial({ color: 0xdff6ff, emissive: 0xffe9c9, emissiveIntensity: 0.5 }), lr0 = new THREE.Mesh(new THREE.TorusGeometry(0.0688, 0.0062, 16, 80), led); lr0.scale.z = 0.5; at(lr0, 0, 0, 0.0635); pod.add(lr0);
    // glass: black well, the iris deep inside, coated front element
    pod.add(at(new THREE.Mesh(new THREE.CircleGeometry(LR, 64), new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.35 })), 0, 0, 0.0634));
    const eye = at(new THREE.Group(), 0, 0, 0.0637); pod.add(eye); const irisM = new THREE.MeshBasicMaterial({ map: T.iris, transparent: true, toneMapped: false }); eye.add(new THREE.Mesh(new THREE.CircleGeometry(0.0515, 64), irisM));
    const lidM = M.orange.clone(); lidM.map = null; lidM.color.set(0xd65f1c); lidM.side = 2; const lowM = M.dark.clone(); lowM.side = 2; const lid = fan(lidM), low = fan(lowM); at(lid, 0, 0, 0.0652); at(low, 0, 0, 0.0652); pod.add(lid, low);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 48, 16, 0, 2 * PI, 0, Math.asin(LR / 0.12)), new THREE.MeshPhysicalMaterial({ color: 0x8fb4ff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.13, clearcoat: 1, specularIntensity: 1, depthWrite: false })); gl.rotation.x = PI / 2; gl.position.z = 0.0705 - Math.sqrt(0.12 ** 2 - LR ** 2); pod.add(gl);
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })); at(hl, -0.018, 0.02, 0.0715); pod.add(hl); const h2 = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 20), new THREE.MeshBasicMaterial({ color: 0xcdf3ff, transparent: true, opacity: 0.75 })); at(h2, 0.017, -0.019, 0.0712); pod.add(h2);
    // the hood over the lens: folded sheet metal on a pivot. It is his eyebrow
    const brow = at(new THREE.Group(), 0, 0, 0); pod.add(brow); const hs = new THREE.Shape(); const r0 = 0.084, r1 = 0.091, a0 = PI * 0.2; hs.absarc(0, 0, r1, a0, PI - a0, false); hs.absarc(0, 0, r0, PI - a0, a0, true); hs.closePath();
    brow.add(at(mesh(new THREE.ExtrudeGeometry(hs, { depth: 0.058, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 40 }), wear >= 0.6 && s < 0 ? M.steel : M.orange), 0, 0, 0.044));
    // what he read, shown on the glass during a close-up
    const rc = document.createElement('canvas'); rc.width = rc.height = 256; const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace;
    const read = new THREE.Mesh(new THREE.CircleGeometry(LR, 48), new THREE.MeshBasicMaterial({ map: rt, transparent: true, opacity: 0, toneMapped: false })); at(read, 0, 0, 0.0649); read.visible = false; pod.add(read);
    pods.push({ pod, eye, brow, lid, low, hl, h2, irisM, led, s, read, rc, rt, glass: [gl] });
  }
  // the flip-down loupe on his left lens
  const lp = at(new THREE.Group(), 0.194, 0.055, 0.05); head.add(lp); lp.add(xc(0.012, 0.012, 0.026, M.steel, 28)); const la = new THREE.Group(); lp.add(la);
  const link = rbox(0.007, 0.062, 0.01, M.alu, 0.002); at(link, 0.004, 0.03, 0); la.add(link); const lr = at(new THREE.Group(), -0.097, 0.062, 0); la.add(lr); lr.add(at(rbox(0.05, 0.007, 0.008, M.alu, 0.002), 0.078, -0.002, 0));
  lr.add(mesh(new THREE.TorusGeometry(0.05, 0.0055, 16, 56), M.brass)); lr.add(new THREE.Mesh(new THREE.CircleGeometry(0.048, 48), new THREE.MeshPhysicalMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.2, roughness: 0.03, clearcoat: 1, side: 2, depthWrite: false })));
  const eyeLight = new THREE.PointLight(0x9fe6ff, 0, 1.2, 2); at(eyeLight, 0, -0.02, 0.3); head.add(eyeLight);
  const hat = at(new THREE.Group(), 0, 0.071, -0.036); hat.rotation.set(-0.08, 0, 0.06); hat.scale.setScalar(0.25);   // on the left camera, so it moves with it
  const crown = new THREE.Group(); crown.scale.setScalar(0.25); head.add(crown);   // hats that cover both cameras
  // everything that stays put inside its group becomes one piece
  const inHand = arms.flatMap(({ hand }) => ['part', 'bit', 'cup'].map((k) => hand.userData[k]).filter(Boolean));
  fuse(wheel); fuse(rider, [upper]); fuse(B, cells);
  for (const { arm, fore } of arms) { fuse(fore, inHand); fuse(arm, [fore]); }
  fuse(neck); for (const p of pods) { fuse(p.brow); fuse(p.pod, [p.eye, p.brow, p.lid, p.low, p.hl, p.h2, p.read, ...p.glass]); } fuse(la);
  root.scale.setScalar(1.55);
  pods[0].pod.add(hat);
  const bot = { root, wheel, rider, upper, head, pods, arms, cells, hat, crown, eyeLight, cord, loupe: la, M };
  applyPose(bot, REST); return bot;
}
export function dispose(bot) { bot.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && !Object.values(TX).includes(o.material.map)) o.material.map.dispose(); }); }
// Text on one lens: a number, and what it counts. color: the course's.
export function setReadout(bot, i, big, small, color) {
  const p = bot.pods[i], g = p.rc.getContext('2d'); g.clearRect(0, 0, 256, 256);
  g.fillStyle = '#05090d'; g.fillRect(0, 0, 256, 256); g.textAlign = 'center'; g.fillStyle = color; const font = getComputedStyle(document.body).fontFamily || 'system-ui';
  let s = 96; do { s -= 4; g.font = `700 ${s}px ${font}`; } while (g.measureText(big).width > 204 && s > 30);
  g.textBaseline = 'middle'; g.fillText(big, 128, 116); g.font = `600 27px ${font}`; g.fillStyle = 'rgba(235,245,250,.86)'; g.fillText(small, 128, 176); p.rt.needsUpdate = true;
}
// A pose is a flat set of numbers, so torque.js can ease each one on its own.
// open 0 shut .. 1 wide (dR: the right eye's difference). tilt + gentle or sad, - strict. smile: the lower shutter rises. gx, gy: gaze.
// Arms: x forward/back, z out to the side, e elbow, i folded in. ring: ring lights. loupe 1 = over his eye. read: numbers on the glass.
export const REST = { open: 0.93, dR: 0, tilt: 0.1, smile: 0, gx: 0, gy: 0, hx: 0, hy: 0, hz: 0, lift: 0, lx: 0.12, lz: 0.1, le: -1.5, li: 0.75, rx: 0.12, rz: 0.1, re: -1.5, ri: 0.75, glow: 1, ring: 0.12, loupe: 0, read: 0 };
const SEG = 180, SIDE = 5, TURNS = 20;
export function applyPose(b, q) {
  b.head.rotation.set(q.hx, q.hy, q.hz); b.head.position.y = HY + q.lift;
  b.pods.forEach((p, i) => {
    const o = clamp(q.open + (i ? q.dR : 0)), R = q.read;
    p.eye.position.set(q.gx * 0.017, q.gy * 0.015, p.eye.position.z); p.pod.rotation.set(-q.gy * 0.12, q.gx * 0.14, p.s * -(0.13 + q.tilt * 0.3));
    p.brow.rotation.z = p.s * -q.tilt * 0.8; p.brow.position.y = -(1 - o) * 0.02;
    p.lid.visible = o < 0.98; if (p.lid.visible) shut(p.lid, o * 2 - 1, true); p.lid.rotation.z = p.s * -q.tilt * 0.75;
    p.low.visible = q.smile > 0.01; if (p.low.visible) shut(p.low, -(1 - q.smile * 0.9), false);
    p.irisM.color.setScalar(q.glow); p.irisM.opacity = 1 - R; p.read.visible = R > 0.01; p.read.material.opacity = R; p.read.rotation.z = -p.pod.rotation.z;
    p.led.emissiveIntensity = q.ring; p.led.color.setScalar(0.16 + Math.min(1, q.ring) * 0.6);
    p.hl.visible = o > 0.45 && R < 0.5; p.h2.visible = o > 0.3 && R < 0.5; p.hl.position.x = -0.018 + q.gx * 0.005; p.hl.position.y = Math.min(0.02, LR * (o * 2 - 1) - 0.012) + q.gy * 0.004;
  });
  const [l, r] = b.arms;
  l.arm.rotation.set(q.lx, 0, -q.lz); r.arm.rotation.set(q.rx, 0, q.rz); l.fore.rotation.set(q.le, 0, q.li); r.fore.rotation.set(q.re, 0, -q.ri);
  b.loupe.rotation.x = q.loupe * 3.9 - 1.35;
  hang(b, `${q.lx.toFixed(2)},${q.lz.toFixed(2)},${q.le.toFixed(2)},${q.li.toFixed(2)}`);
}
// The coil cord from his chest to the gripper's wrist, re-hung only when that arm has moved.
const vA = new THREE.Vector3(), vW = new THREE.Vector3(), vM = new THREE.Vector3(), vP = new THREE.Vector3(), vT = new THREE.Vector3(), vU = new THREE.Vector3(), vV = new THREE.Vector3(), vN = new THREE.Vector3(), vB = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function hang(b, key) {
  if (b.cordKey === key) return; b.cordKey = key;
  const g = b.cord.geometry;
  if (!g.attributes.position) {
    const n = (SEG + 1) * SIDE, ix = []; for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    for (let i = 0; i < SEG; i++) for (let j = 0; j < SIDE; j++) { const a = i * SIDE + j, c = i * SIDE + (j + 1) % SIDE; ix.push(a, a + SIDE, c, c, a + SIDE, c + SIDE); } g.setIndex(ix); b.cord.frustumCulled = false;
  }
  // the wrist in the upper body's own space: walk up the arm's groups
  vW.set(0, -0.055, 0.017); for (let o = b.arms[0].fore; o && o !== b.upper; o = o.parent) { o.updateMatrix(); vW.applyMatrix4(o.matrix); }
  vA.set(0.047, 0.07, 0.086); vM.addVectors(vA, vW).multiplyScalar(0.5); vM.y = Math.min(vA.y, vW.y) - 0.035; vM.z = Math.max(vA.z, vW.z) + 0.02;
  const pos = g.attributes.position, nor = g.attributes.normal;
  const point = (t, out) => { const k = 1 - t; out.set(0, 0, 0).addScaledVector(vA, k * k).addScaledVector(vM, 2 * k * t).addScaledVector(vW, t * t); vT.set(0, 0, 0).addScaledVector(vM, 2 * k - 2 * t).addScaledVector(vA, -2 * k).addScaledVector(vW, 2 * t).normalize(); vU.crossVectors(UP, vT).normalize(); vV.crossVectors(vT, vU); };
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, a = t * TURNS * 2 * PI, r = 0.0062 * Math.min(1, t * 9, (1 - t) * 9); point(t, vP);
    vN.copy(vU).multiplyScalar(Math.cos(a)).addScaledVector(vV, Math.sin(a)); vP.addScaledVector(vN, r);
    vB.copy(vU).multiplyScalar(-Math.sin(a)).addScaledVector(vV, Math.cos(a)); vB.addScaledVector(vT, 0.25).normalize(); vB.cross(vN).normalize();          // across the coil's own direction
    for (let j = 0; j < SIDE; j++) { const c = j / SIDE * 2 * PI, k = i * SIDE + j, nx = vN.x * Math.cos(c) + vB.x * Math.sin(c), ny = vN.y * Math.cos(c) + vB.y * Math.sin(c), nz = vN.z * Math.cos(c) + vB.z * Math.sin(c); pos.setXYZ(k, vP.x + nx * 0.0021, vP.y + ny * 0.0021, vP.z + nz * 0.0021); nor.setXYZ(k, nx, ny, nz); }
  }
  pos.needsUpdate = nor.needsUpdate = true;
}
