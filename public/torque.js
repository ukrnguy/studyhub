// Torque: Vlad's workshop companion, drawn live in 3D (three.js). A small robot on one wheel: a chainring hub, a turntable
// waist so his upper body turns on its own, a short trapezoid body with orange plates front and back and gears and wires
// between them, two boxy arms with pincer hands, and a binocular head (two eye pods) that tilts with his mood.
// His space is the page itself plus a window showing the real weather. Mood comes from charge (full / steady / low),
// night puts him to sleep, an assessment soon makes him pace, app events make him react.
// One renderer and one canvas for the whole app.

import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const C = { orange: 0xe2661f, dark: 0x1d1d22, steel: 0xa9adb3, eye: 0x63dcff, wood: 0x6b4026, wall: 0x2b231d, rug: 0x7a2f1f, amber: 0xffa63a };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- the room: one soft block in the app's own colour
function std(color, rough = 0.5, metal = 0, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); }
function box(w, h, d, mat, r = 0.02) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
// a closed polygon with every corner rounded (radius per corner)
function roundedShape(pts) {
  const sh = new THREE.Shape(), n = pts.length, V = (p) => new THREE.Vector2(p[0], p[1]);
  for (let i = 0; i < n; i++) {
    const p = V(pts[i]), a = V(pts[(i + n - 1) % n]), c = V(pts[(i + 1) % n]), r = pts[i][2];
    const p1 = p.clone().add(a.clone().sub(p).normalize().multiplyScalar(r)), p2 = p.clone().add(c.clone().sub(p).normalize().multiplyScalar(r));
    if (i === 0) sh.moveTo(p1.x, p1.y); else sh.lineTo(p1.x, p1.y);
    sh.quadraticCurveTo(p.x, p.y, p2.x, p2.y);
  }
  sh.closePath(); return sh;
}
// his space: the page itself. Only the window floats there, plus a faint contact shadow so he stands on something.
function buildRoom(scene, bg) {
  const roomMat = std(bg, 0.9), frameMat = std(bg, 0.8); frameMat.color.multiplyScalar(0.88);
  const win = new THREE.Group(); at(win, -0.75, 1.45, -1.0); scene.add(win);
  win.add(at(box(1.18, 0.98, 0.07, frameMat, 0.12), 0, 0, 0));
  win.add(at(box(1.26, 0.06, 0.18, frameMat, 0.03), 0, -0.52, 0.06));                                  // sill
  const wc = document.createElement('canvas'); wc.width = 256; wc.height = 212;
  const wtex = new THREE.CanvasTexture(wc); wtex.colorSpace = THREE.SRGBColorSpace;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.82), new THREE.MeshBasicMaterial({ map: wtex, toneMapped: false })); at(glass, 0, 0, 0.04); win.add(glass);
  win.add(at(box(0.035, 0.82, 0.03, frameMat, 0.012), 0, 0, 0.055), at(box(1.0, 0.035, 0.03, frameMat, 0.012), 0, 0.05, 0.055));   // muntins
  win.traverse((o) => { o.castShadow = false; });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.ShadowMaterial({ opacity: 0.12 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  scene.add(new THREE.HemisphereLight(0xfffaf2, 0x8a7a68, 1.2));
  const key = new THREE.SpotLight(0xffe6cc, 30, 14, 1.0, 1, 1.3); at(key, 0.9, 5, 1.6); key.target.position.set(0.2, 0, 0);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 8; key.shadow.bias = -0.0004; scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xffe7cc, 0.5); at(fill, -3, 2.5, 3); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xcfe2ff, 0.9); at(rim, -1.5, 2.2, -3); scene.add(rim);   // a cool edge light from behind, so he reads against the page
  // a soft blob of shade right under the wheel, so he sits on the page instead of floating
  const bc = document.createElement('canvas'); bc.width = bc.height = 128; const bg2 = bc.getContext('2d'), rg = bg2.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, 'rgba(0,0,0,.38)'); rg.addColorStop(0.5, 'rgba(0,0,0,.14)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); bg2.fillStyle = rg; bg2.fillRect(0, 0, 128, 128);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.003; scene.add(blob);
  const home = new THREE.Vector3(0.3, 0, 0.1);
  // the perfect-day flag: a little pennant he plants beside his spot
  const flag = new THREE.Group(); at(flag, 0.85, 0, -0.25); flag.visible = false; scene.add(flag);
  flag.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 10), std(0xc6cad0, 0.3, 0.8)), 0, 0.375, 0));
  const pen = new THREE.Shape(); pen.moveTo(0, 0); pen.lineTo(0.3, -0.08); pen.lineTo(0, -0.17); pen.closePath();
  const penM = new THREE.Mesh(new THREE.ShapeGeometry(pen), new THREE.MeshStandardMaterial({ color: 0xffcf5a, emissive: 0xffb020, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.6 }));
  at(penM, 0.012, 0.74, 0); flag.add(penM);
  flag.traverse((o) => { o.castShadow = true; });
  return { roomMat, frameMat, wc, wtex, win, blob, flag, penM, wiped: 0, home, pad: home, bag: new THREE.Vector3(99, 0, 99), window: new THREE.Vector3(-0.6, 0, -0.5), center: new THREE.Vector3(-0.05, 0, 0.3) };
}
// the weather outside, redrawn about 12 times a second while visible: sky by day or night, clouds, fog, rain, snow
function drawWeather(room, sky, t) {
  const g = room.wc.getContext('2d'), w = room.wc.width, h = room.wc.height, night = sky.night;
  const gr = g.createLinearGradient(0, 0, 0, h), dull = Math.min(1, (sky.cloud || 0) * 1.1);
  const top = night ? [14, 22, 50] : [92, 150, 214], bot = night ? [40, 52, 92] : [196, 220, 240], grey = night ? [34, 36, 44] : [176, 182, 192];
  const mix = (c) => c.map((x, i) => Math.round(x + (grey[i] - x) * dull));
  gr.addColorStop(0, `rgb(${mix(top)})`); gr.addColorStop(1, `rgb(${mix(bot)})`); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  if (!night && dull < 0.5) { g.fillStyle = 'rgba(255,240,200,.85)'; g.beginPath(); g.arc(w * 0.78, h * 0.24, 16, 0, 7); g.fill(); }
  if (night && dull < 0.6) { g.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 18; i++) g.fillRect((i * 71) % w, (i * 37) % (h * 0.6), 1.5, 1.5); }
  // distant pine tree line and snowy ground
  g.fillStyle = night ? '#141a24' : '#5d7266';
  for (let x = -10; x < w + 20; x += 18) { const th = 34 + ((x * 7) % 19); g.beginPath(); g.moveTo(x, h * 0.86); g.lineTo(x + 9, h * 0.86 - th); g.lineTo(x + 18, h * 0.86); g.fill(); }
  g.fillStyle = night ? '#9aa6bf' : '#f4f6f8'; g.fillRect(0, h * 0.85, w, h * 0.15);
  if (dull > 0.25) { g.fillStyle = `rgba(${night ? '70,74,86' : '226,229,234'},${0.35 + dull * 0.4})`; for (let i = 0; i < 5; i++) { const cx = ((i * 83 + t * 6) % (w + 120)) - 60; g.beginPath(); g.ellipse(cx, 22 + (i % 3) * 18, 60, 16, 0, 0, 7); g.fill(); } }
  if (sky.fog) {   // fog on the glass; a wipe from Torque clears it for a while and it slowly mists back
    const clear = room.wiped ? Math.max(0, 1 - (t - room.wiped) / 40) : 0, a = 1 - clear * 0.8;
    const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, `rgba(225,228,232,${0.35 * a})`); f.addColorStop(1, `rgba(225,228,232,${0.85 * a})`); g.fillStyle = f; g.fillRect(0, 0, w, h);
  }
  const n = Math.min(70, (sky.n || 0) * 1.4);
  if (sky.k === 'snow' || sky.k === 'grains') { g.fillStyle = 'rgba(255,255,255,.95)'; for (let i = 0; i < n; i++) { const x = ((i * 53) + Math.sin(t + i) * 8 + t * 10) % w, y = ((i * 29) + t * (18 + (i % 5) * 4)) % h, s = sky.k === 'grains' ? 1.5 : 2 + (i % 3); g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); } }
  if (sky.k === 'rain' || sky.k === 'drizzle') { g.strokeStyle = 'rgba(210,225,245,.7)'; g.lineWidth = sky.k === 'rain' ? 1.4 : 0.8; const L = sky.k === 'rain' ? 14 : 7; for (let i = 0; i < n; i++) { const x = (i * 41) % w, y = ((i * 31) + t * 260) % (h + L); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y + L); g.stroke(); } }
  if (sky.thunder && Math.sin(t * 0.7) > 0.985) { g.fillStyle = 'rgba(240,244,255,.7)'; g.fillRect(0, 0, w, h); }
  // frost creeping in from the corners, and a soft glass sheen
  const fr = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, h * 0.85); fr.addColorStop(0, 'rgba(255,255,255,0)'); fr.addColorStop(1, 'rgba(240,248,255,.55)');
  g.fillStyle = fr; g.fillRect(0, 0, w, h);
  room.wtex.needsUpdate = true;
}

// ---------------------------------------------------------------- Torque himself
const phys = (c, r = 0.3, cc = 0.6) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: cc, clearcoatRoughness: 0.2 });
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; return o; };
function toothed(r, teeth, inner, hole, depth, mat) {
  const sh = new THREE.Shape(), n = teeth * 4;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, rr = (i % 4 === 1 || i % 4 === 2) ? r : r * inner; i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  const h = new THREE.Path(); h.absarc(0, 0, r * hole, 0, Math.PI * 2, true); sh.holes.push(h);
  return mesh(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }), mat);
}
function chainring(r, teeth, mat, depth) {   // the app icon: a chainring with a check-mark spider
  const g = new THREE.Group(); g.add(toothed(r, teeth, 0.88, 0.62, depth, mat));
  const ck = new THREE.Shape(); ck.moveTo(-0.5, 0.05); ck.lineTo(-0.18, -0.3); ck.lineTo(0.5, 0.38); ck.lineTo(0.38, 0.5); ck.lineTo(-0.18, -0.06); ck.lineTo(-0.38, 0.16); ck.closePath();
  const c = mesh(new THREE.ExtrudeGeometry(ck, { depth, bevelEnabled: false }), mat); c.scale.set(r * 0.62, r * 0.62, 1); g.add(c); return g;
}
function wire(pts, color, r = 0.008) { return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 8), std(color, 0.5)); }
function trapezoid(top, bot, h, d, mat, r, bev) {
  const sh = new THREE.Shape(), P = [[-bot / 2, -h / 2], [bot / 2, -h / 2], [top / 2, h / 2], [-top / 2, h / 2]];
  P.forEach((p, k) => { const v = new THREE.Vector2(...p), A = new THREE.Vector2(...P[(k + 3) % 4]).sub(v).normalize().multiplyScalar(r), B = new THREE.Vector2(...P[(k + 1) % 4]).sub(v).normalize().multiplyScalar(r);
    k ? sh.lineTo(v.x + A.x, v.y + A.y) : sh.moveTo(v.x + A.x, v.y + A.y); sh.quadraticCurveTo(v.x, v.y, v.x + B.x, v.y + B.y); });
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 4, curveSegments: 10 }); g.translate(0, 0, -d / 2); return mesh(g, mat);
}
function grain(streaks) {   // brushed metal (streaks) or a fine cast grain, as a bump + roughness map
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < (streaks ? 900 : 2600); i++) {
    const v = 110 + Math.random() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v})`;
    if (streaks) g.fillRect(Math.random() * 256, Math.random() * 256, 30 + Math.random() * 90, 1); else g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
}
function stencil(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
  g.fillStyle = color; g.font = '700 64px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 50);
  g.globalCompositeOperation = 'destination-out'; g.fillRect(0, 46, 256, 6);   // the stencil bridge gap
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}
function buildBot() {
  const M = { shell: phys(0xdedbd4, 0.35, 0.5), orange: phys(0xec7a2c, 0.32, 0.7), dark: std(0x2b2d33, 0.5, 0.35), steel: std(0xc6cad0, 0.28, 0.9), brass: std(0xd6a446, 0.3, 0.9),
    tire: std(0x232328, 0.85), glass: phys(0x0b0e14, 0.05, 1), eye: std(0x0a2f3a, 0.2, 0, { emissive: C.eye, emissiveIntensity: 1.3 }), white: std(0xffffff, 0.2, 0, { emissive: 0xffffff, emissiveIntensity: 1.5 }),
    amber: std(0xffb341, 0.3, 0.6, { emissive: 0xffb341, emissiveIntensity: 0.2 }), bulb: std(C.amber) };
  const brushed = grain(true), cast = grain(false);
  for (const m of [M.steel, M.brass]) { m.bumpMap = brushed; m.bumpScale = 0.6; m.roughnessMap = brushed; }
  for (const m of [M.shell, M.orange]) { m.bumpMap = cast; m.bumpScale = 0.25; }
  const root = new THREE.Group();
  // the wheel, and everything above it pivots on the axle so he can lean and balance
  const wheel = new THREE.Group(); at(wheel, 0, 0.14, 0); root.add(wheel);
  const tire = mesh(new THREE.TorusGeometry(0.105, 0.04, 24, 64), M.tire); tire.rotation.y = Math.PI / 2; tire.scale.z = 1.25; wheel.add(tire);
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, n = box(0.05, 0.012, 0.02, M.tire, 0.004); at(n, 0, Math.cos(a) * 0.143, Math.sin(a) * 0.143); n.rotation.x = -a; wheel.add(n); }
  const rim = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 40), M.dark); rim.rotation.z = Math.PI / 2; wheel.add(rim);
  for (const s of [-1, 1]) { const c = chainring(0.068, 12, M.amber, 0.012); c.rotation.y = s * Math.PI / 2; at(c, s * 0.03, 0, 0); wheel.add(c); }
  const axle = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.11, 16), M.steel); axle.rotation.z = Math.PI / 2; wheel.add(axle);
  const rider = new THREE.Group(); at(rider, 0, 0.14, 0); root.add(rider);
  for (const s of [-1, 1]) rider.add(at(box(0.022, 0.19, 0.05, M.dark, 0.01), s * 0.062, 0.085, 0));                   // fork
  rider.add(at(box(0.17, 0.06, 0.13, M.shell, 0.026), 0, 0.18, -0.005));                                                // base
  rider.add(at(mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.022, 32), M.steel), 0, 0.222, -0.01));                    // turntable
  rider.add(at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 24), M.dark), 0, 0.245, -0.01));
  const upper = new THREE.Group(); at(upper, 0, -0.035, 0); rider.add(upper);
  // the body: a short trapezoid, orange plates front and back, gears and wires showing between
  const T = new THREE.Group(); at(T, 0, 0.385, -0.01); upper.add(T);
  const hw = (y) => 0.062 + 0.036 * (y + 0.08) / 0.16;
  T.add(trapezoid(0.196, 0.13, 0.16, 0.14, M.dark, 0.015, 0.008));
  const gears = [];
  for (const s of [-1, 1]) {
    const g1 = toothed(0.042, 10, 0.8, 0.28, 0.012, M.brass); g1.rotation.y = s * Math.PI / 2; at(g1, s * (hw(-0.02) + 0.004), -0.02, -0.025); T.add(g1);
    const g2 = toothed(0.026, 8, 0.8, 0.28, 0.012, M.steel); g2.rotation.y = s * Math.PI / 2; at(g2, s * (hw(0.035) + 0.004), 0.035, -0.045); T.add(g2);
    gears.push([g1, s], [g2, -s * 1.6]);
    if (s > 0) { const c = chainring(0.026, 9, M.amber, 0.01); c.rotation.y = Math.PI / 2; at(c, hw(-0.04) + 0.008, -0.04, 0.045); T.add(c); }
    const W = (pts, col, r) => T.add(wire(pts.map(([dx, y, z]) => [s * (hw(y) + dx), y, z]), col, r));
    W([[-0.005, 0.065, 0.07], [0.022, 0.036, 0.02], [0.015, -0.014, -0.03], [-0.005, -0.065, -0.06]], 0xd8452f);
    W([[-0.005, 0.058, -0.07], [0.02, 0, -0.04], [0.024, -0.05, 0.03], [-0.005, -0.072, 0.07]], 0x2f7fd8, 0.007);
    W([[-0.005, -0.014, 0.075], [0.018, -0.007, 0.06], [0.02, 0.05, 0.03], [-0.005, 0.072, 0]], 0xe8c23a, 0.006);
  }
  T.add(at(trapezoid(0.25, 0.17, 0.19, 0.02, M.orange, 0.03, 0.009), 0, 0, 0.1), at(trapezoid(0.25, 0.17, 0.19, 0.02, M.orange, 0.03, 0.009), 0, 0, -0.1));
  const groove = std(0x6e3412, 0.7);
  T.add(at(box(0.19, 0.004, 0.003, groove, 0.001), 0, 0.012, 0.1205), at(box(0.004, 0.07, 0.003, groove, 0.001), 0, -0.05, 0.1205));   // panel lines
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.026), stencil('T-01', '#4a2410')); at(tag, -0.042, -0.05, 0.1205); T.add(tag);
  const tagB = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.04), stencil('T-01', '#4a2410')); tagB.rotation.y = Math.PI; at(tagB, 0, 0, -0.1205); T.add(tagB);
  const gadget = toothed(0.03, 9, 0.8, 0.3, 0.014, M.brass); at(gadget, 0, -0.085, 0.2); gadget.visible = false; T.add(gadget);
  const cells = [0, 1, 2].map((i) => { const m = at(box(0.04, 0.022, 0.01, std(0x55ff99, 0.3, 0, { emissive: 0x55ff99, emissiveIntensity: 1.5 }), 0.007), -0.05 + i * 0.05, 0.045, 0.12); T.add(m); return m; });
  for (const [x, y] of [[-0.1, 0.075], [0.1, 0.075], [-0.07, -0.075], [0.07, -0.075]]) T.add(at(mesh(new THREE.SphereGeometry(0.009, 10, 8), M.steel), x, y, 0.119));
  // arms: side hubs, boxy arm, pincer hand
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); at(sh, s * 0.142, 0.035, 0); T.add(sh);
    const hub = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.035, 20), M.steel); hub.rotation.z = Math.PI / 2; sh.add(hub);
    const arm = new THREE.Group(); at(arm, s * 0.03, 0, 0); arm.rotation.x = -0.9; sh.add(arm);
    arm.add(at(box(0.05, 0.13, 0.055, M.shell, 0.016), 0, -0.05, 0));
    const hand = new THREE.Group(); at(hand, 0, -0.12, 0); hand.rotation.x = 0.45; arm.add(hand);
    hand.add(box(0.058, 0.032, 0.045, M.dark, 0.01));
    const fingers = [];
    for (const fx of [-0.016, 0.016]) { const f = box(0.017, 0.05, 0.016, M.shell, 0.005); at(f, fx, -0.035, -0.008); f.rotation.x = -0.35; hand.add(f); fingers.push(f); }
    const th = box(0.017, 0.042, 0.016, M.shell, 0.005); at(th, 0, -0.028, 0.02); th.rotation.x = 0.45; hand.add(th);
    if (s > 0) {
      const cup = new THREE.Group(); at(cup, 0, -0.07, 0.03); cup.visible = false; hand.add(cup);
      const gold = std(0xffcf5a, 0.25, 0.9, { emissive: 0x8a5a00, emissiveIntensity: 0.25 });
      cup.add(at(mesh(new THREE.CylinderGeometry(0.045, 0.025, 0.06, 20), gold), 0, -0.01, 0));
      cup.add(at(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8), gold), 0, -0.055, 0), at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 16), gold), 0, -0.075, 0));
      for (const hx of [-1, 1]) { const hd = mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 12, Math.PI), gold); hd.rotation.z = hx * Math.PI / 2; at(hd, hx * 0.045, -0.005, 0); cup.add(hd); }
      hand.userData.cup = cup;
    }
    arms.push({ arm, hand, s });
  }
  // the head: two eye pods on a hinge, straight on the body
  const head = new THREE.Group(); at(head, 0, 0.592, -0.005); head.scale.setScalar(1.18); upper.add(head);
  head.add(at(box(0.08, 0.05, 0.08, M.dark, 0.015), 0, -0.07, -0.02));
  const pods = [];
  for (const s of [-1, 1]) {
    const pod = new THREE.Group(); at(pod, s * 0.1, 0, 0); head.add(pod);
    pod.add(box(0.18, 0.15, 0.17, M.shell, 0.05));
    pod.add(at(box(0.182, 0.018, 0.12, M.orange, 0.008), 0, 0.068, 0.028));
    const rimE = mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.03, 40), M.dark); rimE.rotation.x = Math.PI / 2; at(rimE, 0, -0.008, 0.09); pod.add(rimE);
    pod.add(at(mesh(new THREE.CircleGeometry(0.052, 40), M.glass), 0, -0.008, 0.106));
    const iris = new THREE.Group(); at(iris, 0, -0.008, 0.107); pod.add(iris);
    iris.add(new THREE.Mesh(new THREE.CircleGeometry(0.03, 36), M.eye));
    iris.add(at(new THREE.Mesh(new THREE.CircleGeometry(0.011, 16), M.white), -0.012, 0.014, 0.001), at(new THREE.Mesh(new THREE.CircleGeometry(0.005, 12), M.white), 0.013, -0.012, 0.001));
    const lid = box(0.13, 0.07, 0.012, M.shell, 0.005); at(lid, 0, 0.03, 0.109); lid.scale.y = 0.01; lid.visible = false; pod.add(lid);
    pods.push({ pod, iris, lid, s });
  }
  const eyeLight = new THREE.PointLight(C.eye, 0.2, 1, 2); at(eyeLight, 0, 0, 0.3); head.add(eyeLight);
  const hat = new THREE.Group(); at(hat, 0, 0.072, -0.01); hat.scale.setScalar(0.34); head.add(hat);
  const lid = new THREE.Object3D(); lid.scale.y = 0.02;
  root.scale.setScalar(1.55);
  return { root, wheel, rider, upper, head, pods, arms, gears, lid, cells, gadget, hat, eyeLight, M, legs: [], flaps: [], jaw: new THREE.Object3D(), bulb: new THREE.Object3D() };
}

// Monthly items: unlocked by reaching the month's study target, worn for that month only.
export const ITEMS = {
  '2026-11': { name: 'Climber\'s polka-dot cap', make: (M) => {
    const g = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(0xfafafa, 0.6)); cap.scale.set(1.15, 0.55, 1.05); g.add(cap);
    const brim = at(box(0.36, 0.025, 0.2, std(0xfafafa, 0.6), 0.01), 0, 0.01, 0.36); g.add(brim);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.4, f = i % 2 ? 0.45 : 0.82; const d = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), std(0xd91f26, 0.5)); at(d, Math.cos(a) * f * 0.3, Math.sqrt(1 - f * f) * 0.143 + 0.004, Math.sin(a) * f * 0.273); d.scale.y = 0.4; g.add(d); }   // dots sit on the dome
    return g;
  } },
  '2026-12': { name: 'Wool toque with a pom-pom', make: () => {
    const g = new THREE.Group(), m = std(0x2f6fb0, 0.85);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), m); cap.scale.set(1.25, 0.95, 1.15); g.add(cap);
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 28), std(0xf2efe8, 0.9)), 0, 0.02, 0));
    g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), std(0xf2efe8, 0.95)), 0, 0.28, 0));
    return g;
  } },
  '2027-01': { name: 'Aviator goggles', make: () => {
    const g = new THREE.Group();
    g.add(at(box(0.78, 0.05, 0.66, std(0x4a2e1c, 0.7), 0.02), 0, -0.1, 0));
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 20), std(0x9ad2ff, 0.05, 0.3, { transparent: true, opacity: 0.8 })); l.rotation.x = Math.PI / 2; at(l, s * 0.12, -0.08, 0.33); g.add(l); }
    return g;
  } },
};
// Holiday mood: a Santa hat (only when no earned item is being worn), a knit scarf, and in his room a small lit tree and a wreath.
function santaHat() {
  const g = new THREE.Group(), red = std(0xb3202a, 0.85), fur = std(0xf4f1ea, 0.95);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.62, 28, 4, true), red); cone.position.y = 0.3; cone.rotation.z = -0.32; cone.position.x = 0.08; g.add(cone);
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.065, 12, 36), fur); brim.rotation.x = Math.PI / 2; brim.position.y = 0.02; g.add(brim);
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), fur), 0.27, 0.53, 0));
  g.traverse((o) => { o.castShadow = true; });
  return g;
}
function scarf() {
  const g = new THREE.Group(), knit = std(0xb3202a, 0.95), stripe = std(0xf4f1ea, 0.95);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 10, 32), knit); ring.rotation.x = Math.PI / 2; ring.scale.set(1.35, 1, 1); g.add(ring);
  for (const y of [-0.01, 0.012]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.087, 0.0285, 6, 32, Math.PI * 0.18), stripe); r.rotation.x = Math.PI / 2; r.scale.set(1.35, 1, 0.25); r.position.y = y; r.rotation.z = 1.2; g.add(r); }
  // one end hangs down the front, a little to the side, with two white stripes
  const tail = new THREE.Group(); at(tail, 0.06, -0.01, 0.09); tail.rotation.set(0.25, 0, 0.12); g.add(tail);
  tail.add(at(box(0.055, 0.15, 0.018, knit, 0.008), 0, -0.07, 0));
  for (const y of [-0.105, -0.125]) tail.add(at(box(0.057, 0.008, 0.02, stripe, 0.002), 0, y, 0));
  g.traverse((o) => { o.castShadow = true; });
  return g;
}
function xmasRoom(scene) {
  const g = new THREE.Group(); g.visible = false;
  // a small tree in the back corner, with bulbs that twinkle
  const tree = new THREE.Group(); at(tree, 0.95, 0, -0.75); g.add(tree);
  const pine = std(0x1f4d33, 0.9), bulbs = [];
  tree.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 10), std(0x5a3a22, 0.9)), 0, 0.06, 0));
  [[0.3, 0.36, 0.3], [0.24, 0.3, 0.52], [0.16, 0.24, 0.72]].forEach(([r, h, y]) => tree.add(at(new THREE.Mesh(new THREE.ConeGeometry(r, h, 16), pine), 0, y, 0)));
  tree.add(at(new THREE.Mesh(new THREE.OctahedronGeometry(0.045), std(0xffd27a, 0.3, 0.6, { emissive: 0xffc04a, emissiveIntensity: 1.2 })), 0, 0.88, 0));
  const cols = [0xffcf7a, 0xe0614f, 0x86c493, 0x9ccbe8];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, y = 0.2 + (i / 16) * 0.58, r = 0.3 * (1 - (y - 0.12) / 0.85) + 0.02;
    const m = std(cols[i % 4], 0.3, 0, { emissive: cols[i % 4], emissiveIntensity: 1.4 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), m); at(b, Math.cos(a) * r, y, Math.sin(a) * r); tree.add(b); bulbs.push(m);
  }
  const glow = new THREE.PointLight(0xffb45a, 0.5, 1.6, 2); at(glow, 0, 0.5, 0.25); tree.add(glow);
  // a wreath on the wall beside the window
  const wreath = new THREE.Group(); at(wreath, 0.9, 1.5, -0.99); g.add(wreath);
  wreath.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 10, 28), pine));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; wreath.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), std(0xc8202c, 0.4)), Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.045)); }
  const bow = std(0xc8202c, 0.6);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 14), bow); l.scale.set(1, 0.6, 1); at(l, s * 0.035, -0.16, 0.05); wreath.add(l); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  return { group: g, bulbs };
}

export const itemOf = (month) => ITEMS[month] || ITEMS[Object.keys(ITEMS).sort().filter((k) => k <= month).pop()] || ITEMS['2026-11'];

// ---------------------------------------------------------------- the live companion
let T = null;
export function torque() { if (!T) T = make(); return T; }

function make() {
  const canvas = document.createElement('canvas'); canvas.className = 'tq-canvas';
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); } catch { return null; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();   // no background: the page shows around the room block
  renderer.setClearColor(0x000000, 0);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
  const css = () => (getComputedStyle(document.documentElement).getPropertyValue('--bg') || '#1f1a16').trim();
  let bgNow = css();
  const room = buildRoom(scene, new THREE.Color(bgNow)), bot = buildBot(); scene.add(bot.root);
  const xmas = xmasRoom(scene), wrap = scarf(); at(wrap, 0, 0.505, -0.005); wrap.visible = false; bot.upper.add(wrap);
  let holiday = false, santa = null;
  bot.root.position.copy(room.home);
  let sky = { k: '', n: 0, cloud: 0, night: false }, wxT = 0;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  let view = 'room', host = null, raf = 0, last = 0, visible = true, item = null, itemKey = '';

  // ------------------------------------------------ behaviour
  const S = { work: null, sky: {}, mood: 'steady', charge: 0.6, night: false, exam: false, act: null, t0: 0, until: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), talkUntil: 0, nextBlink: 1, lookAt: new THREE.Vector2(), look: new THREE.Vector2(), sitting: 1, z: [],
    // roaming: the page moves him (drive, in screen px/s), a finger draws his eyes (follow), the phone's tilt shifts the view
    drv: { vx: 0, vy: 0, at: 0 }, follow: { x: 0, y: 0, until: 0 }, tilt: new THREE.Vector2(), tiltAt: new THREE.Vector2(), flags: {}, hold: false };
  const now = () => performance.now() / 1000;
  function start(act, dur, extra = {}) { Object.assign(S, { act, t0: now(), until: now() + dur }, extra); }
  function walkTo(p, then) { const d = bot.root.position.distanceTo(p); start('walk', Math.max(0.6, d / 0.7), { from: bot.root.position.clone(), to: p.clone(), then }); }
  // a spot is fine only if all of him stays inside the room block from where the camera stands
  const probe = new THREE.Vector3();
  function inView(p) {
    if (view === 'focus') return true;
    for (const [dx, dy, dz] of [[-0.42, 0, 0], [0.42, 0, 0], [-0.42, 1.25, 0], [0.42, 1.25, 0], [0, 1.45, 0.3]]) {
      probe.set(p.x + dx, p.y + dy, p.z + dz).project(camera);
      if (Math.abs(probe.x) > 0.9 || probe.y > 0.62 || probe.y < -0.95) return false;   // the top band is kept for his speech bubble
    }
    return true;
  }
  function spot() {
    for (let i = 0; i < 14; i++) { const p = new THREE.Vector3(lerp(-0.7, 0.7, Math.random()), 0, lerp(-0.35, 0.45, Math.random())); if (inView(p)) return p; }
    return room.home.clone();
  }
  const safe = (p) => (inView(p) ? p : spot());
  // On the page (roam) he never wanders off: the page moves him. Here he only does things on the spot.
  function decideRoam() {
    const r = Math.random(), F = S.flags, wx = S.sky || {};
    if (S.work) return start('work', 6);
    if (S.night) return start('sleep', 8);
    if (F.tired && r < 0.22) return start('yawn', 2.8);
    if (F.worried && r < 0.2) return start('worried', 3);
    if (F.excited && r < 0.2) return start('excited', 2.2);
    if (wx.temp != null && wx.temp <= -12 && r < 0.06) return start('shiver', 2.4);
    if (S.mood === 'low') return start(r < 0.45 ? 'slump' : r < 0.7 ? 'tap' : 'idle', 4 + Math.random() * 3);
    if (S.mood === 'full') {
      if (r < 0.12) return start('dance', 3.2);
      if (r < 0.24) return start('hop', 0.9);
      return start('idle', 4 + Math.random() * 3);
    }
    if (r < 0.15) return start('sit', 6);
    return start('idle', 4 + Math.random() * 4);
  }
  function decide() {
    if (view === 'roam') return decideRoam();
    const r = Math.random();
    if (S.work) { if (bot.root.position.distanceTo(room.home) > 0.05) return walkTo(room.home.clone(), () => start('work', 6)); return start('work', 6); }
    const atPad = bot.root.position.distanceTo(room.pad) < 0.1 || !inView(room.pad);   // if his spot is out of view on this screen, he stays put
    if (S.night && !S.work) return atPad ? start('sleep', 8) : walkTo(room.pad.clone(), () => start('sleep', 8));
    if (S.exam && r < 0.4) return start('pace', 5, { from: safe(room.center.clone()) });
    // the weather outside his window sometimes gets his attention
    const wx = S.sky || {}, near = (then) => walkTo(safe(room.window.clone()), then);
    if (!S.exam && r < 0.3) {
      if (wx.fog && room.wiped < now() - 30) return near(() => start('wipe', 2.6));
      if ((wx.k === 'snow' || wx.k === 'grains' || wx.k === 'rain' || wx.k === 'drizzle' || wx.thunder) && r < 0.2) return near(() => start('gaze', 5));
      if (wx.temp != null && wx.temp <= -12 && r < 0.12) return start('shiver', 2.4);
      if (!wx.night && !wx.k && (wx.cloud || 0) < 0.3 && r < 0.1) return start('shade', 2.2);
    }
    if (S.mood === 'low') {
      if (!atPad) return walkTo(room.pad.clone(), () => start('sit', 2));
      return start(r < 0.5 ? 'slump' : 'tap', 4 + Math.random() * 3);
    }
    if (S.mood === 'full') {
      if (r < 0.25) return start('dance', 3.2);
      if (r < 0.45) return start('hop', 0.9);
      if (r < 0.7) return walkTo(spot(), () => start('idle', 2));
      return start('idle', 3 + Math.random() * 2);
    }
    if (r < 0.25) return walkTo(safe(room.window.clone()), () => start('gaze', 4));
    if (r < 0.5) return walkTo(safe(room.pad.clone()), () => start('sit', 5));
    if (r < 0.7) return walkTo(safe(room.center.clone()), () => start('idle', 3));
    return start('idle', 3 + Math.random() * 3);
  }

  const k0 = (t) => clamp((t - S.t0) / Math.max(0.01, S.until - S.t0));
  let roll = 0, lastPos = new THREE.Vector3().copy(bot.root.position), lean = 0, heading = 0;
  function pose(dt) {
    const t = now(), k = k0(t), slow = S.mood === 'low' ? 0.6 : S.mood === 'full' ? 1.25 : 1;
    let lift = 0, sway = 0, pitch = 0, yaw = null, lidTarget = 0.03, sit = 0, spin = 0, talk = 0, armUp = 0, wave = 0, armR = 0, nod = 0, spread = 0;
    let eyeGlow = S.mood === 'low' ? 0.7 : S.mood === 'full' ? 1.5 : 1.15;
    let tilt = S.mood === 'full' ? 0.16 : S.mood === 'low' ? -0.16 : 0.06, cellsBoot = -1, driveSpeed = 0, freeSpin = 0;
    // being rolled across the page: the wheel turns with the distance and he faces where he's going
    const rolling = t - S.drv.at < 0.15 && (S.drv.vx || S.drv.vy);
    if (rolling) {
      const pxu = Math.max(1, S.pxPerUnit || 60), vx = S.drv.vx / pxu, vy = S.drv.vy / pxu;
      driveSpeed = Math.hypot(vx, vy); yaw = clamp(Math.atan2(vx, vy * 0.6), -2, 2);   // never fully away from you freeSpin = driveSpeed * dt / (0.145 * 1.55);
      if (S.act !== 'dangle') { S.act = 'roll'; S.until = t + 0.2; }
    } else if (S.act === 'roll') S.until = 0;
    if (view === 'roam' && !rolling) heading = 0;   // stopped on the page: wheel square to the screen again
    switch (S.act) {
      case 'roll': lidTarget = 0; armUp = 0.25; break;
      case 'dangle': { lift = 0.1 + Math.sin(t * 3) * 0.02; armUp = 1.1; spread = 0.35; sway = Math.sin(t * 2.4) * 0.14; lidTarget = 0; eyeGlow = 1.7; freeSpin = dt * 9; S.until = t + 1; break; }
      case 'boot': {   // powering up: dark and asleep, eyes flicker on, cells fill one by one, he stands and looks around
        sit = k < 0.55 ? 1 : 1 - ease(clamp((k - 0.55) / 0.25)); lidTarget = k < 0.32 ? 1 : k < 0.5 ? 0.35 : 0.03;
        eyeGlow = k < 0.3 ? 0.05 : k < 0.5 ? (Math.sin(t * 47) > 0.1 ? 1.6 : 0.15) : 1.4;
        cellsBoot = clamp((k - 0.15) / 0.45) * 3;
        if (k > 0.8) { S.lookAt.set(Math.sin((k - 0.8) * 30) * 0.7, 0); }
        if (k > 0.6 && k < 0.8) lift = Math.sin(Math.PI * (k - 0.6) / 0.2) * 0.06;
        break;
      }
      case 'yawn': { const h = Math.sin(Math.PI * k); armUp = h * 1.7; spread = h * 0.45; nod = -h * 0.3; lidTarget = 0.35 + h * 0.6; eyeGlow *= 0.8; sway = Math.sin(t * 1.3) * 0.04 * h; talk = h > 0.4 ? 0.6 : 0; break; }
      case 'excited': { const ph = (t - S.t0) * 12; lift = Math.abs(Math.sin(ph)) * 0.08; armUp = 1.3 + Math.sin(ph) * 0.4; wave = Math.sin(ph) * 0.3; spin = Math.sin(ph * 0.25) * 0.5; eyeGlow = 1.9; lidTarget = 0; tilt = 0.22; break; }
      case 'worried': { S.lookAt.set(Math.sin(t * 4.5) * 0.75, 0.1); spread = -0.32; armUp = 0.3 + Math.sin(t * 9) * 0.08; sway = Math.sin(t * 11) * 0.015; tilt = -0.24; lidTarget = 0.12; eyeGlow = 1.0; nod = 0.08; break; }
      case 'celebrate': { const h = Math.abs(Math.sin(Math.PI * k * 2)); spin = ease(k) * Math.PI * 4; lift = h * 0.2; armUp = 1.8; wave = Math.sin(t * 12) * 0.5; eyeGlow = 2; lidTarget = 0; tilt = 0.2; break; }
      case 'walk': { bot.root.position.lerpVectors(S.from, S.to, ease(k)); const d = new THREE.Vector3().subVectors(S.to, S.from); if (d.lengthSq() > 1e-4) yaw = Math.atan2(d.x, d.z); break; }
      case 'sit': sit = 0.4; lidTarget = 0.25; break;
      case 'sleep': sit = 1; lidTarget = 1; eyeGlow = 0.1; break;
      case 'slump': sit = 0.8; lidTarget = 0.5; sway = Math.sin(t * 0.7) * 0.03; break;
      case 'tap': lidTarget = 0.45; armUp = Math.max(0, Math.sin(t * 7)) * 0.35; break;     // strict: one pincer taps, eyes narrowed at you
      case 'gaze': yaw = Math.PI; break;
      case 'hop': { const h = Math.sin(Math.PI * k); lift = h * 0.22; spin = ease(k) * Math.PI * 2; armUp = h * 1.6; lidTarget = 0; break; }
      case 'dance': { const ph = (t - S.t0) * 7; lift = Math.abs(Math.sin(ph)) * 0.04; sway = Math.sin(ph) * 0.14; spin = Math.sin(ph * 0.5) * 0.8; armUp = 1.2; wave = Math.sin(ph * 2) * 0.5; break; }
      case 'pace': { const ph = (t - S.t0) * 0.9; bot.root.position.set(S.from.x + Math.sin(ph) * 0.4, 0, S.from.z); yaw = Math.cos(ph) > 0 ? Math.PI / 2 : -Math.PI / 2; break; }
      case 'wake': { lidTarget = k < 0.4 ? 1 - k / 0.4 : 0.03; lift = k > 0.5 ? Math.sin(Math.PI * (k - 0.5) / 0.5) * 0.12 : 0; armUp = k > 0.5 ? 1.4 : 0; break; }
      case 'wave': armR = 2.3; wave = Math.sin(t * 14) * 0.35; lidTarget = 0.2; break;
      case 'nod': nod = Math.sin(k * Math.PI * 4) * 0.22; break;
      case 'shrug': { const h = Math.sin(Math.PI * k); armUp = h * 0.5; spread = h * 0.6; lift = h * 0.02; break; }
      case 'spin': spin = ease(k) * Math.PI * 2; lift = Math.sin(Math.PI * k) * 0.05; break;
      case 'work': {   // tinkering: both pincers on a little gear, head down, focused
        const ph = t * 6; armUp = 0.45; wave = Math.sin(ph) * 0.12; nod = 0.3 + Math.sin(t * 0.9) * 0.04; lidTarget = 0.22; spread = -0.18;
        S.workArm = Math.sin(ph + Math.PI) * 0.12; break;
      }
      case 'wipe': yaw = Math.PI; armR = 2.1; wave = Math.sin(t * 11) * 0.45; if (k > 0.3 && room.wiped < now() - 5) room.wiped = now(); break;
      case 'shiver': sway = Math.sin(t * 46) * 0.035; spread = -0.35; armUp = 0.2; lidTarget = 0.35; break;
      case 'shade': armR = 2.55; nod = -0.12; lidTarget = 0.3; S.look.x = Math.sin(t * 0.8) * 0.5; break;
      case 'trophy': { spin = ease(clamp(k * 1.6)) * Math.PI * 2; lift = Math.sin(Math.PI * clamp(k * 1.6)) * 0.12; armR = 2.6; lidTarget = 0; wave = Math.sin(t * 6) * 0.08; break; }
      case 'plant': { const h = Math.sin(Math.PI * k); armR = 1.6 + h; nod = h * 0.2; if (k > 0.5) room.flag.visible = true; break; }
      case 'show': { spin = ease(k) * Math.PI * 2; lift = Math.sin(Math.PI * k) * 0.08; armUp = 1; break; }
      default: break;
    }
    if (t < S.talkUntil) { talk = Math.sin(t * 9) * 0.5 + 0.5; wave = Math.max(wave, Math.sin(t * 4) * 0.35); }
    // rolling: the wheel turns with the distance travelled; he leans into speed and keeps balancing when still
    const moved = new THREE.Vector3().subVectors(bot.root.position, lastPos); lastPos.copy(bot.root.position);
    const speed = moved.length() / Math.max(dt, 1e-3);
    if (yaw != null && S.act !== 'gaze') heading = yaw;
    const dh = Math.atan2(Math.sin(heading - bot.root.rotation.y), Math.cos(heading - bot.root.rotation.y)); bot.root.rotation.y += dh * Math.min(1, dt * 6);
    const fwd = moved.dot(new THREE.Vector3(Math.sin(bot.root.rotation.y), 0, Math.cos(bot.root.rotation.y)));
    roll += fwd / (0.145 * 1.55) + freeSpin; bot.wheel.rotation.x = roll;
    lean = lerp(lean, driveSpeed ? clamp(driveSpeed * 0.35, 0, 0.3) : clamp(speed * 0.5, 0, 0.3) * Math.sign(fwd || 1), Math.min(1, dt * 4));
    S.sitting = lerp(S.sitting, sit, Math.min(1, dt * 3));
    const balance = Math.sin(t * 1.9 * slow) * 0.025 + Math.sin(t * 3.1) * 0.01;
    bot.rider.rotation.set(lean + balance + S.sitting * 0.22, 0, sway);
    bot.root.position.y = lift;
    // upper body turns on the turntable: toward you, or where he's looking; the base keeps its heading
    const camYaw = Math.atan2(camera.position.x - bot.root.position.x, camera.position.z - bot.root.position.z);
    let face = (S.act === 'gaze' ? Math.PI : camYaw) - bot.root.rotation.y + S.look.x * 0.6;
    face = Math.atan2(Math.sin(face), Math.cos(face)); face = clamp(face, -1.6, 1.6);
    if (S.act === 'walk' || S.act === 'pace' || S.act === 'roll') face *= 0.5;
    bot.upper.rotation.y = lerp(bot.upper.rotation.y, face + spin, Math.min(1, dt * 5));
    bot.head.rotation.set(S.look.y * 0.4 + S.sitting * 0.35 - talk * 0.05 + nod, S.look.x * 0.2, Math.sin(t * 0.8) * 0.03);
    // eyes: pods tilt with mood, lids close for blinks and sleep, iris glow pulses as he talks
    const following = t < S.follow.until && S.act !== 'boot' && S.act !== 'sleep' && S.act !== 'worried';
    if (following && host) {   // his eyes and head go to the finger: where it is on screen against where his head is
      bot.head.getWorldPosition(headPt); headPt.project(camera);
      const r = canvas.getBoundingClientRect(), hx = r.left + (headPt.x + 1) / 2 * r.width, hy = r.top + (1 - headPt.y) / 2 * r.height;
      S.lookAt.set(clamp((S.follow.x - hx) / (innerWidth * 0.45), -1, 1), clamp((S.follow.y - hy) / (innerHeight * 0.5), -0.8, 0.8));
    }
    if (t > S.nextBlink) { S.blink = t; S.nextBlink = t + 2.5 + Math.random() * 4; if (!following && Math.random() < 0.4) S.lookAt.set((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.3); }
    S.look.lerp(S.lookAt, Math.min(1, dt * 3));
    const blink = S.blink && t - S.blink < 0.16 ? 1 - Math.abs((t - S.blink) / 0.08 - 1) : 0;
    bot.lid.scale.y = lerp(bot.lid.scale.y, Math.max(lidTarget, blink), Math.min(1, dt * 14));
    const L = bot.lid.scale.y;
    bot.pods.forEach((P) => { P.pod.rotation.z = lerp(P.pod.rotation.z, -P.s * tilt, Math.min(1, dt * 4)); P.iris.scale.y = 1 - L * 0.92; P.iris.position.y = -0.008 - L * 0.012 - S.look.y * 0.01; P.iris.position.x = S.look.x * 0.014; P.lid.visible = L > 0.05; P.lid.scale.y = L; P.lid.position.y = 0.06 - L * 0.035; });
    bot.M.eye.emissiveIntensity = lerp(bot.M.eye.emissiveIntensity, eyeGlow + talk * 0.5, Math.min(1, dt * 6)); bot.eyeLight.intensity = bot.M.eye.emissiveIntensity * 0.12;
    // arms: forward by default, droop when low, up when hyped, one waves as he talks
    const droop = S.mood === 'low' ? 0.5 : 0;
    bot.arms.forEach((A, i) => { const x = -0.9 + droop + S.sitting * 0.5 - armUp - (i ? wave + armR : (S.act === 'work' ? S.workArm || 0 : 0)); A.arm.rotation.x = lerp(A.arm.rotation.x, x, Math.min(1, dt * 8)); A.arm.rotation.z = lerp(A.arm.rotation.z, A.s * (armUp * 0.25 + spread), Math.min(1, dt * 8)); });
    bot.gadget.visible = S.act === 'work'; const cup = bot.arms[1].hand.userData.cup; if (cup) cup.visible = S.act === 'trophy';
    if (room.flag.visible) room.penM.rotation.y = Math.sin(t * 3) * 0.25; if (bot.gadget.visible) bot.gadget.rotation.z += dt * 2.2;
    room.blob.position.set(bot.root.position.x, 0.003, bot.root.position.z); room.blob.material.opacity = 1 - Math.min(0.6, bot.root.position.y * 2.5);
    bot.gears.forEach(([g, r]) => { g.rotation.z += dt * r * (S.act === 'sleep' ? 0.1 : S.act === 'work' ? 4 : 0.8 + speed * 6); });
    // charge shows on the three chest lights
    const cc = S.charge >= 0.7 ? 0x55ff99 : S.charge >= 0.35 ? 0xffc23a : 0xff4a3a;
    if (cellsBoot >= 0) bot.cells.forEach((m, i) => { const on = cellsBoot >= i + 1, part = !on && cellsBoot > i; m.material.color.setHex(on || part ? 0x55ff99 : 0x222222); m.material.emissive.setHex(on || part ? 0x55ff99 : 0x111111); m.material.emissiveIntensity = on ? 1.6 : part ? 0.6 : 0.15; });
    else if (S.work) {
      const p = clamp((Date.now() - S.work.start) / Math.max(60e3, S.work.planned * 60e3)), lit = p * 3;
      bot.cells.forEach((m, i) => { const full = lit >= i + 1, cur = !full && lit > i; m.material.color.setHex(full || cur ? 0x55ff99 : 0x222222); m.material.emissive.setHex(full || cur ? 0x55ff99 : 0x111111); m.material.emissiveIntensity = full ? 1.6 : cur ? 0.5 + (Math.sin(t * 4) * 0.5 + 0.5) * 1.3 : 0.2; });
    } else bot.cells.forEach((m, i) => { const on = S.charge > i / 3 + 0.05; m.material.emissive.setHex(on ? cc : 0x111111); m.material.color.setHex(on ? cc : 0x222222); m.material.emissiveIntensity = S.charge < 0.35 && on ? 1 + Math.sin(t * 3) * 0.8 : 1.5; });
    if (t > S.until && S.act !== null) { const then = S.then; S.then = null; S.act = null; if (then) then(); }
    if (S.act === null && !S.hold) decide();
  }

  // The camera for a view and a host size. roam: just him, close, following him, with room around him for hops and arms.
  const tmpCam = new THREE.PerspectiveCamera(30, 1, 0.1, 40), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  function camFor(v, w, h, p, cam) {
    cam.aspect = Math.max(1, w) / Math.max(1, h); cam.updateProjectionMatrix();
    const close = v === 'focus', roam = v === 'roam', fit = Math.max(1, (roam ? 0.8 : close ? 0.85 : 1.3) / cam.aspect);
    const look = roam ? V3(p.x, 0.75, p.z) : close ? V3(room.home.x, 0.95, room.home.z) : V3(-0.1, 0.95, -0.25);
    const dir = V3((roam ? 0.12 : close ? 0.15 : 0.3) + S.tilt.x * 0.35, (roam ? 0.2 : close ? 0.18 : 0.28) + S.tilt.y * 0.18, 1).normalize();
    const dist = (roam ? 4.4 : close ? 3.8 : 4.5) * fit;
    cam.position.copy(look).addScaledVector(dir, dist); cam.lookAt(look); cam.updateMatrixWorld();
    return dist;
  }
  // a world point seen through a view's camera in a w x h host: px from the host's top-left, and px per world unit there
  function projectIn(v, w, h, pt, rootAt) {
    camFor(v, w, h, rootAt || pt, tmpCam);
    const a = pt.clone().project(tmpCam), b = pt.clone().add(V3(0, 1, 0)).project(tmpCam);
    return { x: (a.x + 1) / 2 * w, y: (1 - a.y) / 2 * h, ppu: Math.abs(a.y - b.y) / 2 * h };
  }

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    if (!visible || !host || document.hidden) return;
    // a host that changes size (he grows or shrinks on the page) is resized and drawn in the same frame, so it never flashes blank
    const hw = host.clientWidth, hh = host.clientHeight, resized = hw > 1 && (hw !== sizeW || hh !== sizeH);
    if (resized) { sizeW = hw; sizeH = hh; renderer.setSize(hw, hh, false); }
    else if (ms - last < 33) return;   // about 30 fps is plenty, and kinder to the battery
    const dt = Math.min(0.1, Math.max(0.001, (ms - last) / 1000)); last = ms;
    const roam = view === 'roam';
    S.tilt.lerp(S.tiltAt, Math.min(1, dt * 3));
    room.win.visible = view === 'room';
    xmas.group.visible = holiday && view === 'room';
    if (xmas.group.visible) for (let i = 0; i < xmas.bulbs.length; i++) xmas.bulbs[i].emissiveIntensity = 0.5 + 1.1 * (0.5 + 0.5 * Math.sin(ms / 1000 * (0.9 + (i % 5) * 0.23) + i * 1.7)) ** 2;
    if (S.winIn) { const k = clamp((now() - S.winIn) / 0.7); room.win.scale.setScalar(0.001 + ease(k) * 0.999); if (k >= 1) S.winIn = 0; }
    const dist = camFor(view, host.clientWidth, host.clientHeight, bot.root.position, camera);
    S.pxPerUnit = host.clientHeight / (2 * dist * Math.tan((camera.fov * Math.PI) / 360));
    if (!roam && ms - wxT > 80) { wxT = ms; drawWeather(room, sky, ms / 1000); }
    pose(dt);
    const flagOn = room.flag.visible; if (roam) room.flag.visible = false;
    renderer.render(scene, camera);
    room.flag.visible = flagOn;
    placeBubble();
  }
  // Speech: one balloon for every place he can be, floating over the page (never clipped by his box). It grows out
  // of his head, the words come in one by one, and it follows him; below him if he's near the top of the screen.
  const balloon = document.createElement('div'); balloon.className = 'tq-say2'; balloon.hidden = true; balloon.setAttribute('role', 'status');
  balloon.innerHTML = '<div class="tq-say2-in"><p class="tq-t"></p><div class="tq-acts"></div></div><i class="tq-tail"></i>';
  (document.getElementById('app') || document.body).appendChild(balloon);
  let bubbleUntil = 0, speech = '', bubble = balloon;
  const headPt = new THREE.Vector3();
  function hideBalloon() { if (balloon.hidden || balloon.classList.contains('bye')) return; balloon.classList.add('bye'); setTimeout(() => { if (balloon.classList.contains('bye')) { balloon.hidden = true; balloon.classList.remove('bye'); } }, 220); }
  // The badge: when he has something to say he acts it out (an emote) and a small glowing mark appears by his head.
  // Tap the mark, or him, and the words open; he never talks unasked. It fades by itself after two minutes.
  const badge = document.createElement('button'); badge.className = 'tq-badge'; badge.hidden = true; badge.type = 'button'; badge.setAttribute('aria-label', 'Torque has something to say');
  (document.getElementById('app') || document.body).appendChild(badge);
  const GLYPH = { alert: '!', cheer: '✓', go: '›', info: '·', sleep: 'z' };
  let pend = null, pendUntil = 0;
  function placeBadge() {
    if (badge.hidden) return;
    if (!pend || now() > pendUntil || !host || !balloon.hidden) { badge.classList.add('off'); if (!pend || now() > pendUntil || !host) { pend = null; setTimeout(() => { if (!pend) badge.hidden = true; }, 220); } return; }
    badge.classList.remove('off');
    bot.head.getWorldPosition(headPt); headPt.y += 0.25; headPt.project(camera);
    const r = canvas.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) { badge.style.visibility = 'hidden'; return; }
    badge.style.visibility = '';
    const hx = r.left + (headPt.x + 1) / 2 * r.width, hy = r.top + (1 - headPt.y) / 2 * r.height, u = (S.pxPerUnit || 60);
    badge.style.setProperty('--bx', clamp(hx + u * 0.3, 6, innerWidth - 30).toFixed(1) + 'px'); badge.style.setProperty('--by', clamp(hy - u * 0.15, 6, innerHeight - 30).toFixed(1) + 'px');
  }
  function placeBubble() {
    placeBadge();
    if (balloon.hidden) return;
    if (now() > bubbleUntil || !host) return hideBalloon();
    bot.head.getWorldPosition(headPt); headPt.y += 0.42; headPt.project(camera);
    const r = canvas.getBoundingClientRect(), bw = balloon.offsetWidth, bh = balloon.offsetHeight;
    if (!r.width || r.bottom < 0 || r.top > innerHeight) { balloon.style.visibility = 'hidden'; return; }
    balloon.style.visibility = '';
    const hx = r.left + (headPt.x + 1) / 2 * r.width, hy = r.top + (1 - headPt.y) / 2 * r.height;
    const below = hy - bh - 14 < 10, left = Math.max(10, Math.min(innerWidth - bw - 10, hx - bw / 2));
    const top = below ? Math.min(innerHeight - bh - 10, hy + (S.pxPerUnit || 60) * 1.9) : hy - bh - 14;
    balloon.classList.toggle('below', below);
    balloon.style.setProperty('--bx', left.toFixed(1) + 'px'); balloon.style.setProperty('--by', top.toFixed(1) + 'px');
    balloon.style.setProperty('--tx', Math.max(22, Math.min(bw - 22, hx - left)).toFixed(1) + 'px');
  }
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let speechAct = '';
  function fill(text, act, card) {
    const words = String(text).split(/\s+/).filter(Boolean);
    balloon.querySelector('.tq-t').innerHTML = card || words.map((w, i) => `<span style="--i:${i}">${esc(w)}</span>`).join(' ');
    balloon.classList.toggle('tqn-card', !!card);
    const acts = balloon.querySelector('.tq-acts'); acts.innerHTML = act || ''; acts.style.setProperty('--d', `${Math.min(1.4, words.length * 0.035 + 0.15)}s`);
    balloon.classList.toggle('has-act', !!act);
  }
  function showBalloon(text, act = '', opt = {}) {
    if (!host || !text) return;
    const secs = opt.long ? 14 + text.split(/\s+/).length * 0.45 : act ? 16 : Math.max(4.5, Math.min(12, 2.4 + text.split(/\s+/).length * 0.38));
    pend = null; badge.classList.add('off'); setTimeout(() => { if (!pend) badge.hidden = true; }, 220);
    speech = text; speechAct = act; fill(text, act, opt.card); bubbleUntil = now() + secs;
    balloon.classList.remove('bye', 'pop', 'open'); balloon.hidden = false; void balloon.offsetWidth; balloon.classList.add('pop'); if (opt.long) balloon.classList.add('open');
    if (opt.onOpen) opt.onOpen();
    S.talkUntil = now() + Math.min(secs, 2.6);
    placeBubble();
  }
  // say(): quiet by default (badge + the caller's emote); open = true shows the words at once (he was asked, or it's a question)
  // opt.card: ready-made markup shown in place of the plain words (the neglected-course warning).
  // opt.long: show every word from the start and stay longer. opt.onOpen: runs when the words are actually on screen.
  function say(text, act = '', kind = 'info', open = false, opt = {}) {
    if (!host || !text) return;
    if (open) return showBalloon(text, act, opt);
    pend = { text, act, opt }; pendUntil = now() + 120; badge.textContent = GLYPH[kind] || 'i'; badge.dataset.k = kind;
    badge.hidden = false; badge.classList.remove('off', 'pop'); void badge.offsetWidth; badge.classList.add('pop'); placeBadge();
  }
  function openSpeech() { if (pend) { const p = pend; showBalloon(p.text, p.act, p.opt); return true; } return false; }
  badge.addEventListener('click', (e) => { e.stopPropagation(); openSpeech(); });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.tq-say2 button')) bubbleUntil = 0; }, true);
  // tap the balloon: read all of it (it stays a little longer); tap again: put it away
  balloon.addEventListener('click', (e) => {
    if (e.target.closest('button, a')) return;
    if (balloon.classList.contains('open')) { bubbleUntil = 0; return; }
    balloon.classList.add('open'); bubbleUntil = Math.max(bubbleUntil, now() + 7);
  });
  void bubble;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let onTap = null;
  function hit(x, y) {
    const r = canvas.getBoundingClientRect(); if (!r.width) return false;
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    return ray.intersectObject(bot.root, true).length > 0;
  }
  function tapped() {
    if (S.act === 'sleep' || S.sitting > 0.9) { start('wake', 1.6); if (onTap) setTimeout(onTap, 1300); return; }
    if (onTap) onTap(); else start('hop', 0.9);
  }
  canvas.addEventListener('click', (e) => {
    if (view === 'roam') return;   // on the page, roam.js handles taps and drags
    const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!ray.intersectObject(bot.root, true).length) return;
    if (S.act === 'sleep' || S.sitting > 0.9) { start('wake', 1.6); if (onTap) setTimeout(onTap, 1300); return; }
    if (onTap) onTap(); else start('hop', 0.9);
  });
  let sizeW = 0, sizeH = 0;
  const ro = null;   // sizes are followed in frame()
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); }) : null;
  function attach(el, which) {
    if (!el) { host = null; return; }
    if (canvas.parentNode !== el) el.appendChild(canvas);
    const moving = host !== el;
    host = el; view = which || 'room';
    if (moving && ro) { ro.disconnect(); ro.observe(el); }   // the balloon is shared, so an unfinished sentence simply carries on
    const r = el.getBoundingClientRect(); renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false); sizeW = el.clientWidth; sizeH = el.clientHeight;
    camera.aspect = Math.max(1, r.width) / Math.max(1, r.height); camera.updateProjectionMatrix();
    if (io) { io.disconnect(); io.observe(el); }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  // the earned monthly item always wins the hat slot; the Santa hat only fills an empty one
  function dress() {
    if (santa) { bot.hat.remove(santa); santa = null; }
    if (holiday && !item) { santa = santaHat(); bot.hat.add(santa); }
    wrap.visible = holiday;
    xmas.group.visible = holiday && view === 'room';
  }
  return {
    attach,
    holiday(on) { holiday = !!on; dress(); },
    set({ charge, night, exam, month, unlocked, phase, sky: wx, work }) {
      S.charge = clamp(charge ?? S.charge); S.mood = S.charge >= 0.7 ? 'full' : S.charge >= 0.35 ? 'steady' : 'low';
      if (night !== S.night) { S.night = night; S.act = null; }
      S.exam = !!exam;
      sky = { ...(wx || {}), night: phase === 'night' || phase === 'dusk' }; S.sky = sky;
      const w = work && work.start ? { start: work.start, planned: work.planned || 25 } : null;
      if (w && !S.work) S.act = null;   // a block starting interrupts whatever he was doing; a block ending lets him celebrate
      S.work = w;
      const nb = css(); if (nb !== bgNow) { bgNow = nb; room.roomMat.color.set(nb); room.frameMat.color.set(nb).multiplyScalar(0.86); }
      const key = unlocked ? month : '';
      if (key !== itemKey) { itemKey = key; if (item) bot.hat.remove(item); item = key ? itemOf(month).make(bot.M) : null; if (item) bot.hat.add(item); dress(); }
    },
    react(ev) {
      if (ev === 'open') start('wake', 1.6);
      if (ev === 'done') start('hop', 0.9);
      if (ev === 'item') start('show', 1.8);
      if (ev === 'talk') S.talkUntil = now() + 2.4;
    },
    say, openSpeech, get pending() { return !!pend && now() < pendUntil; },
    work(w) { if (w && !S.work) S.act = null; S.work = w && w.start ? { start: w.start, planned: w.planned || 25 } : null; },
    flag(on) { if (on && !room.flag.visible && S.act !== 'sleep') start('plant', 1.6); else room.flag.visible = !!on; },
    emote(kind) { const d = { trophy: 3, hop: 0.9, dance: 3, wave: 1.6, nod: 1.1, shrug: 1.2, spin: 1.1, tap: 2.5, slump: 2.5, shiver: 2.4, shade: 2.2, wipe: 2.6, yawn: 2.8, excited: 2.2, worried: 3, celebrate: 2.2 }[kind]; if (d) start(kind, d); },
    onTap(fn) { onTap = fn; },
    // ---- roaming and the opening
    drive(vx, vy) { S.drv.vx = vx; S.drv.vy = vy; S.drv.at = now(); },
    follow(x, y) { S.follow.x = x; S.follow.y = y; S.follow.until = now() + 1.6; },
    tilt(x, y) { S.tiltAt.set(clamp(x, -1, 1), clamp(y, -1, 1)); },
    flags(f) { S.flags = f || {}; },
    hit, tap: tapped,
    get view() { return view; },
    get host() { return host; },
    get busy() { return S.act === 'boot' || S.act === 'celebrate'; },
    // where his body is on screen (viewport px), for handing him from one host to another
    // where his feet are on screen (viewport px) and how many px a metre is there, for handing him between hosts
    screenPos() {
      if (!host) return null;
      const r = canvas.getBoundingClientRect(), f = bot.root.position.clone(); f.y = 0;
      const q = projectIn(view, r.width, r.height, f, bot.root.position);
      return { x: r.left + q.x, y: r.top + q.y, ppu: q.ppu };
    },
    // in a roam host of w x h: his feet and his body box (px from the host's top-left) and px per metre
    roamAnchor(w, h) {
      const o = V3(0, 0, 0), f = projectIn('roam', w, h, o, o), P = (x, y) => projectIn('roam', w, h, V3(x, y, 0), o);
      const L = P(-0.4, 0.5), R = P(0.4, 0.5), T = P(0, 1.45);
      return { fx: f.x, fy: f.y, ppu: f.ppu, l: L.x, r: R.x, t: T.y, b: f.y + 4 };
    },
    // his home spot inside a room host on screen
    roomSpot(el) {
      const r = el.getBoundingClientRect(), q = projectIn('room', r.width, r.height, room.home.clone());
      return { x: r.left + q.x, y: r.top + q.y, ppu: q.ppu };
    },
    cue(name) {
      if (name === 'asleep') { bot.root.position.copy(room.home); lastPos.copy(room.home); S.sitting = 1; bot.lid.scale.y = 1; bot.M.eye.emissiveIntensity = 0.05; S.hold = true; start('sleep', 99); }
      if (name === 'boot') { S.hold = true; start('boot', 2.4); }
      if (name === 'exit') { S.hold = true; heading = Math.PI / 2; start('walk', 1.3, { from: bot.root.position.clone(), to: new THREE.Vector3(2.8, 0, room.home.z) }); }
      if (name === 'home') { if (view === 'roam') S.winIn = now(); S.hold = false; bot.root.position.copy(room.home); lastPos.copy(room.home); S.act = null; }
      if (name === 'free') { S.hold = false; if (S.act === 'sleep' && !S.night) S.act = null; }
      if (name === 'dangle') start('dangle', 1);
      if (name === 'land') start('hop', 0.7);
    },
  };
}
