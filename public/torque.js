// Torque: Vlad's workshop companion, drawn live in 3D (three.js). An inspection robot for small parts that was shipped here
// by mistake; his body is in torque-body.js, this file is what he does. He lives on the page and in his workshop on Progress
// (torque-room.js), which has the real weather in its window. Mood comes from charge (full / steady / low), night puts him to sleep, an assessment soon makes him
// pace, app events make him react, and the footage behind him lights him. torque-close.js brings him up to the glass.
// One renderer and one canvas for the whole app.

import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { buildWorkshop } from './torque-room.js';
import { HATS } from './torque-hats.js';
import { buildParcel } from './torque-parcel.js';
import { buildBot, applyPose, dispose, setReadout, REST, WEAR_STEPS } from './torque-body.js';

const C = { orange: 0xe2661f, dark: 0x1d1d22, steel: 0xa9adb3, eye: 0x63dcff, wood: 0x6b4026, wall: 0x2b231d, rug: 0x7a2f1f, amber: 0xffa63a };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

function std(color, rough = 0.5, metal = 0, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); }
function box(w, h, d, mat, r = 0.02) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
// what is around him everywhere: light, a contact shadow so he stands on something, and his perfect-day flag
function buildRoom(scene) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.ShadowMaterial({ opacity: 0.12 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const hemi = new THREE.HemisphereLight(0xfffaf2, 0x8a7a68, 1.2), key = new THREE.SpotLight(0xffe6cc, 30, 14, 1.0, 1, 1.3); at(key, 0.9, 5, 1.6); key.target.position.set(0.2, 0, 0);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 8; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01;
  const fill = new THREE.DirectionalLight(0xffe7cc, 0.5), rim = new THREE.DirectionalLight(0xcfe2ff, 0.9); at(fill, -3, 2.5, 3); at(rim, -1.5, 2.2, -3);   // rim: an edge light from behind, so he reads against the page
  scene.add(hemi, key, key.target, fill, rim);
  // a soft blob of shade right under the wheel, so he sits on the page instead of floating
  const bc = document.createElement('canvas'); bc.width = bc.height = 128; const bg2 = bc.getContext('2d'), rg = bg2.createRadialGradient(64, 64, 4, 64, 64, 62);
  rg.addColorStop(0, 'rgba(0,0,0,.38)'); rg.addColorStop(0.5, 'rgba(0,0,0,.14)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); bg2.fillStyle = rg; bg2.fillRect(0, 0, 128, 128);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.003; scene.add(blob);
  const home = new THREE.Vector3(-0.08, 0, 0.2);   // on the rug
  // the perfect-day flag: a little pennant he plants beside his spot
  const flag = new THREE.Group(); at(flag, 0.66, 0, 0.12); flag.visible = false; scene.add(flag);
  flag.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 10), std(0xc6cad0, 0.3, 0.8)), 0, 0.375, 0));
  const pen = new THREE.Shape(); pen.moveTo(0, 0); pen.lineTo(0.3, -0.08); pen.lineTo(0, -0.17); pen.closePath();
  const penM = new THREE.Mesh(new THREE.ShapeGeometry(pen), new THREE.MeshStandardMaterial({ color: 0xffcf5a, emissive: 0xffb020, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.6 }));
  at(penM, 0.012, 0.74, 0); flag.add(penM);
  flag.traverse((o) => { o.castShadow = true; });
  return { lights: { hemi, key, fill, rim }, blob, flag, penM, ground, wiped: 0, home, window: new THREE.Vector3(-0.5, 0, -0.45), center: new THREE.Vector3(-0.05, 0, 0.3) };
}
// the weather outside, redrawn about 12 times a second while visible: sky by day or night, clouds, fog, rain, snow
function drawWeather(room, sky, t) {
  const g = room.pane.getContext('2d'), w = room.pane.width, h = room.pane.height, night = sky.night;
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
  room.weather.needsUpdate = true;
}

// ---------------------------------------------------------------- what he wears
// Monthly items: unlocked by reaching the month's study target. He puts one on now and then (torqueHat in render.js).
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
  ...HATS,   // January to April 2027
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
  const tree = new THREE.Group(); at(tree, -1.68, 0, -0.68); g.add(tree);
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
  // a wreath on the wall; torque.js hangs it inside the old tire when there is one
  const wreath = new THREE.Group(); at(wreath, -0.12, 1.86, -0.98); g.add(wreath);
  wreath.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 10, 28), pine));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; wreath.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), std(0xc8202c, 0.4)), Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.045)); }
  const bow = std(0xc8202c, 0.6);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 14), bow); l.scale.set(1, 0.6, 1); at(l, s * 0.035, -0.16, 0.05); wreath.add(l); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  return { group: g, bulbs, wreath };
}

// The light in a shot, read from its still: sky and ground colour, how bright it is, and where its brightest patch sits.
// He is lit with it: that patch edges him from behind, and he is darker in front the more the shot is against the light.
const STUDIO = { sky: [1, 0.98, 0.95], ground: [0.54, 0.48, 0.41], hemi: 1.2, keyC: [1, 0.9, 0.8], key: 30, rimC: [0.81, 0.89, 1], rim: 0.9, rimX: -1.5, fillC: [1, 0.9, 0.8], fill: 0.5, env: 0.35 };
// his workshop, by day and by night (its own lamp and window add to this)
const SHOP = { sky: [0.81, 0.85, 0.92], ground: [0.3, 0.27, 0.24], hemi: 0.75, keyC: [1, 0.95, 0.9], key: 17, rimC: [1, 1, 1], rim: 0, rimX: -1.5, fillC: [1, 0.9, 0.8], fill: 0, env: 0.12 }, SHOP_NIGHT = { ...SHOP, sky: [0.5, 0.56, 0.72], hemi: 0.5, key: 12 };
const SHOP_DARK = { ...SHOP_NIGHT, sky: [0.55, 0.62, 0.8], ground: [0.18, 0.19, 0.23], hemi: 0.42, keyC: [0.66, 0.74, 1], key: 2.6, env: 0.05 };   // lights off, moonlight only

export function lightFrom(d, w, h) {   // d: RGBA pixels of a small copy
  const mean = (y0, y1) => { const s = [0, 0, 0]; for (let i = y0 * w * 4; i < y1 * w * 4; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k]; return s.map((v) => v / ((y1 - y0) * w * 255)); };
  const L = []; for (let i = 0; i < d.length; i += 4) L.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]);
  const cut = [...L].sort((a, b) => b - a)[Math.floor(L.length * 0.04)], hot = [0, 0, 0]; let n = 0, x = 0;
  L.forEach((l, i) => { if (l < cut) return; n++; x += i % w; for (let k = 0; k < 3; k++) hot[k] += d[i * 4 + k] / 255; });
  const key = hot.map((v) => v / n), lum = L.reduce((a, b) => a + b) / L.length / 255, day = Math.min(1, lum * 1.7) ** 1.6;
  const tint = (c, k) => { const m = (c[0] + c[1] + c[2]) / 3, top = Math.max(...c, 0.02); return c.map((v) => clamp((m + (v - m) * k) / top)); }, soft = (c, k) => c.map((v) => 1 + (v - 1) * k);
  const against = 1 - 0.55 * clamp(((key[0] + key[1] + key[2]) / 3 - lum - 0.3) * 4), side = x / n / w > 0.5 ? 1 : -1, sky = mean(0, Math.round(h * 0.53)), ground = mean(Math.round(h * 0.62), h);
  return { sky: soft(tint(sky, 1.5), 0.6), ground: tint(ground, 1.2), hemi: (0.42 + day * 1.4) * against, keyC: soft(tint(sky, 1.2), 0.5), key: (6 + day * 23) * against, rimC: tint(key, 1.5), rim: 4.5 + (1 - day) * 3.5, rimX: side * 3, fillC: tint(key, 1.5), fill: 1, env: 0.12 + day * 0.2 };
}


// Sentences, without tripping on "1,561" or "9:00".
export const sentences = (t) => String(t).split(/(?<=[.!?])\s+(?=["'“]?[A-Z0-9])/).filter(Boolean);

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
  const room = buildRoom(scene), xmas = xmasRoom(scene), wrap = scarf(); at(wrap, 0, 0.19, 0); wrap.scale.setScalar(0.85); wrap.visible = false;
  let bot = buildBot(0), wear = 0; scene.add(bot.root); bot.upper.add(wrap);
  // paint worn by the hours put in; he is rebuilt only when it moves a step (a few times a term)
  function setWear(w) {
    const step = Math.round(clamp(w) * WEAR_STEPS) / WEAR_STEPS; if (step === wear) return;
    const old = bot; wear = step; bot = buildBot(step); bot.root.position.copy(old.root.position); bot.root.rotation.copy(old.root.rotation);
    scene.remove(old.root); old.upper.remove(wrap); bot.upper.add(wrap); for (const k of ['hat', 'crown']) for (const h of [...old[k].children]) bot[k].add(h); bot.hat.position.copy(old.hat.position); bot.hat.rotation.copy(old.hat.rotation); bot.hat.scale.copy(old.hat.scale); scene.add(bot.root); dispose(old);
  }
  // his workshop is built the first time it is needed, and filled again only when something in it has changed
  let shop = null, traces = null, tracesKey = '', lampOn = 1;
  function workshop() {
    if (!shop) shop = buildWorkshop(scene, ITEMS, () => { if (stillEl) still(stillEl, true); });
    if (traces && shop.fill(traces)) { const tire = shop.hasTire(); xmas.wreath.scale.setScalar(tire ? 0.55 : 1); xmas.wreath.position.z = tire ? -0.93 : -0.98; }
    return shop;
  }
  // show or hide everything that belongs to the workshop
  function stage(on) {
    if (on) workshop(); if (shop) shop.group.visible = on;
    room.ground.visible = !on; room.blob.position.y = on ? 0.012 : 0.003; xmas.group.visible = holiday && on;
  }
  function draw() {
    if (shop && shop.group.visible && shop.stale) {   // the lamp's kept shadows, without him or his parcel in them
      const box = parcel && parcel.group.visible; bot.root.visible = room.blob.visible = false; if (box) parcel.group.visible = false;
      renderer.render(scene, camera); bot.root.visible = room.blob.visible = true; if (box) parcel.group.visible = true;
    }
    renderer.render(scene, camera);
  }
  // The workshop without him, as a picture in its place on the page: what you see there while he is out.
  let stillEl = null;
  function still(el, force = false) {
    if (!el || (view === 'room' && host === el)) return;
    stillEl = el;
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    let pic = el.querySelector('canvas.tq-still'); if (!pic) { pic = document.createElement('canvas'); pic.className = 'tq-still'; el.prepend(pic); }
    const key = [tracesKey, w, h, sky.night, sky.k, holiday, room.flag.visible].join('|'); if (!force && pic.dataset.key === key) return; pic.dataset.key = key;
    const was = { view, act: S.act, lit: structuredClone(lit), flag: room.flag.visible }, keepY = room.blob.position.y;
    view = 'room'; S.act = null; stage(true); relight(9); shop.dim(1, sky.night); drawWeather(paneOf(), sky, now()); camFor('room', w, h, room.home, camera); renderer.setSize(w, h, false);
    bot.root.visible = room.blob.visible = false; renderer.render(scene, camera); bot.root.visible = room.blob.visible = true;
    pic.width = canvas.width; pic.height = canvas.height; pic.getContext('2d').drawImage(canvas, 0, 0);
    view = was.view; S.act = was.act; Object.assign(lit, was.lit); stage(false); room.blob.position.y = keepY; relight(0); sizeW = sizeH = 0;   // the next frame sizes and draws him again
    if (host) { sizeW = host.clientWidth; sizeH = host.clientHeight; renderer.setSize(Math.max(1, sizeW), Math.max(1, sizeH), false); camFor(view, sizeW, sizeH, bot.root.position, camera); if (view !== 'room') room.flag.visible = false; draw(); room.flag.visible = was.flag; }
  }
  const paneOf = () => { shop.wiped = room.wiped; return shop; };
  // the light on him: the lamp and window in his workshop, the footage's own light on the page, eased from one to the other
  const lit = structuredClone(STUDIO); let shot = null, shotUrl = '';
  function relight(dt) {
    const inShop = view === 'room', to = inShop ? (S.act === 'sleep' ? SHOP_DARK : sky.night ? SHOP_NIGHT : SHOP) : view === 'focus' || !shot ? STUDIO : shot, k = Math.min(1, dt * 2.5), G = room.lights;
    for (const n in lit) if (Array.isArray(lit[n])) lit[n] = lit[n].map((v, i) => lerp(v, to[n][i], k)); else lit[n] = lerp(lit[n], to[n], k);
    const set = (c, a) => c.setRGB(a[0], a[1], a[2], THREE.SRGBColorSpace);
    set(G.hemi.color, lit.sky); set(G.hemi.groundColor, lit.ground); G.hemi.intensity = lit.hemi; set(G.key.color, lit.keyC); G.key.intensity = lit.key;
    set(G.rim.color, lit.rimC); G.rim.intensity = lit.rim; G.rim.position.x = lit.rimX; set(G.fill.color, lit.fillC); G.fill.intensity = lit.fill; scene.environmentIntensity = lit.env;
    if (inShop) G.key.position.set(1.3, 3.2, 3); else G.key.position.set(0.9, 5, 1.6); G.key.target.position.set(inShop ? -0.1 : 0.2, inShop ? 0.6 : 0, 0); G.key.angle = inShop ? 0.8 : 1;
  }
  let holiday = false, santa = null;
  bot.root.position.copy(room.home);
  let sky = { k: '', n: 0, cloud: 0, night: false }, wxT = 0;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  let view = 'room', host = null, raf = 0, last = 0, visible = true, item = null, itemKey = null;
  const made = {};   // hats he has had on, kept for the next time

  // ------------------------------------------------ a new hat, by parcel (torque-parcel.js)
  // due: the hat waiting for him, set by the page. It comes once he is in his workshop, free, and the room is well in view.
  let parcel = null, due = null, dueAt = 0, unpack = null;   // unpack: { key, onOpen, t, from, worn } while it plays
  const roomSeen = () => { const r = host.getBoundingClientRect(); return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) > r.height * 0.75 && r.left > -8 && r.right < innerWidth + 8; };
  function tryParcel() {
    if (!due || unpack || view !== 'room' || S.enter || S.hold || S.night || S.work || S.act === 'boot' || !due.ready() || !roomSeen()) { if (!unpack) dueAt = now() + 0.9; return; }
    if (now() < dueAt) return;
    if (itemKey) { putOn(''); dueAt = now() + 2; return; }   // the hat he has on comes off first
    const key = due.key; made[key] ||= ITEMS[key].make(bot.M);
    parcel ||= buildParcel(scene); parcel.load(made[key], ITEMS[key].on === 'head'); hideTalk();
    if (santa) { bot.hat.remove(santa); santa = null; }
    unpack = { key, onOpen: due.onOpen, t: 0, from: bot.root.position.clone(), worn: false }; due = null; S.hold = true; S.then = null;
  }
  // He was called away. If the hat is not on yet nothing is written down, and it comes again next time.
  function dropParcel() {
    if (unpack && !unpack.worn) dress();
    if (unpack) { unpack = null; S.hold = false; S.act = null; }
    if (parcel) parcel.clear();
  }
  // one step of the scene; the pose code below adds it to his balance, blinks and easing
  function unpacking(dt) {
    const U = unpack; U.t += dt; const Q = parcel.step(U.t, bot, ITEMS[U.key].on === 'head' ? bot.crown : bot.hat);
    S.act = 'parcel'; S.until = now() + 9; S.then = null; S.talkUntil = 0; S.follow.until = 0;
    bot.root.position.lerpVectors(U.from, Q.root, ease(clamp(U.t / 1.6)));
    if (Q.look) { const p = Q.look; S.lookAt.set(clamp((p.x - bot.root.position.x) * 0.9 - Q.turn * 0.9, -1, 1), clamp((FACE - p.y) * 0.9, -0.8, 0.9)); } else S.lookAt.set(0, 0);
    if (Q.worn && !U.worn) { U.worn = true; itemKey = U.key; swapHat(); U.onOpen(U.key); }
    if (Q.spun) { if (!U.spun) { U.spun = true; bot.upper.rotation.y -= Math.PI * 2; } Q.spin = 0; }   // a full turn done: no unwinding
    if (Q.done) { unpack = null; S.hold = false; S.until = 0; }
    return Q;
  }

  // ------------------------------------------------ behaviour
  const S = { close: null, script: null, work: null, sky: {}, mood: 'steady', charge: 0.6, night: false, exam: false, act: null, t0: 0, until: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), talkUntil: 0, nextBlink: 1, lookAt: new THREE.Vector2(), look: new THREE.Vector2(), sitting: 1, z: [],
    // roaming: the page moves him (drive, in screen px/s), a finger draws his eyes (follow), the phone's tilt shifts the view
    drv: { vx: 0, vy: 0, at: 0 }, follow: { x: 0, y: 0, until: 0 }, tilt: new THREE.Vector2(), tiltAt: new THREE.Vector2(), flags: {}, hold: false };
  const now = () => performance.now() / 1000;
  function start(act, dur, extra = {}) { Object.assign(S, { act, t0: now(), until: now() + dur, then: null }, extra); }   // a new act drops whatever the last one was leading to
  function walkTo(p, then) { const d = bot.root.position.distanceTo(p); start('walk', Math.max(0.6, d / 0.7), { from: bot.root.position.clone(), to: p.clone(), then }); }
  // a spot is fine only if all of him stays inside the room from where the camera stands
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
    for (let i = 0; i < 14; i++) { const p = new THREE.Vector3(lerp(-0.6, 0.35, Math.random()), 0, lerp(0, 0.45, Math.random())); if (inView(p)) return p; }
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
    if (view === 'close') return start('idle', 5);
    if (view === 'roam') return decideRoam();
    const r = Math.random();
    if (S.work) { if (bot.root.position.distanceTo(room.home) > 0.05) return walkTo(room.home.clone(), () => start('work', 6)); return start('work', 6); }
    const atPad = bot.root.position.distanceTo(room.home) < 0.1 || !inView(room.home);   // if his spot is out of view on this screen, he stays put
    if (S.night && !S.work) return atPad ? start('sleep', 8) : walkTo(room.home.clone(), () => start('sleep', 8));
    if (S.exam && r < 0.4) { const c = safe(room.center.clone()); return walkTo(c, () => start('pace', 5, { from: c })); }
    // the weather outside his window sometimes gets his attention
    const wx = S.sky || {}, near = (then) => walkTo(safe(room.window.clone()), then);
    if (!S.exam && r < 0.3) {
      if (wx.fog && room.wiped < now() - 30) return near(() => start('wipe', 2.6));
      if ((wx.k === 'snow' || wx.k === 'grains' || wx.k === 'rain' || wx.k === 'drizzle' || wx.thunder) && r < 0.2) return near(() => start('gaze', 5));
      if (wx.temp != null && wx.temp <= -12 && r < 0.12) return start('shiver', 2.4);
      if (!wx.night && !wx.k && (wx.cloud || 0) < 0.3 && r < 0.1) return start('shade', 2.2);
    }
    if (S.mood === 'low') {
      if (!atPad) return walkTo(room.home.clone(), () => start('sit', 2));
      return start(r < 0.5 ? 'slump' : 'tap', 4 + Math.random() * 3);
    }
    if (S.mood === 'full') {
      if (r < 0.25) return start('dance', 3.2);
      if (r < 0.45) return start('hop', 0.9);
      if (r < 0.7) return walkTo(spot(), () => start('idle', 2));
      return start('idle', 3 + Math.random() * 2);
    }
    if (r < 0.25) return walkTo(safe(room.window.clone()), () => start('gaze', 4));
    if (r < 0.5) return walkTo(safe(room.home.clone()), () => start('sit', 5));
    if (r < 0.7) return walkTo(safe(room.center.clone()), () => start('idle', 3));
    return start('idle', 3 + Math.random() * 3);
  }

  const P = { ...REST };   // the pose as it is now
  const k0 = (t) => clamp((t - S.t0) / Math.max(0.01, S.until - S.t0));
  let roll = 0, lastPos = new THREE.Vector3().copy(bot.root.position), lean = 0, heading = 0;
  function pose(dt) {
    tryParcel(); const Q = unpack && unpacking(dt);
    const t = now(), k = k0(t), slow = S.mood === 'low' ? 0.6 : S.mood === 'full' ? 1.25 : 1;
    let lift = 0, sway = 0, pitch = 0, yaw = null, lidTarget = 0.03, sit = 0, spin = 0, talk = 0, armUp = 0, wave = 0, cock = 0, armR = 0, nod = 0, spread = 0;
    let eyeGlow = S.mood === 'low' ? 0.7 : S.mood === 'full' ? 1.5 : 1.15;
    let tilt = S.mood === 'full' ? 0.16 : S.mood === 'low' ? 0.12 : 0, cellsBoot = -1, driveSpeed = 0, freeSpin = 0;
    // being rolled across the page: the wheel turns with the distance and he faces where he's going
    const rolling = t - S.drv.at < 0.15 && (S.drv.vx || S.drv.vy);
    if (rolling) {
      const pxu = Math.max(1, S.pxPerUnit || 60), vx = S.drv.vx / pxu, vy = S.drv.vy / pxu;
      driveSpeed = Math.hypot(vx, vy); yaw = clamp(Math.atan2(vx, vy * 0.6), -2, 2);   // never fully away from you
      freeSpin = driveSpeed * dt / (0.145 * 1.55);
      if (S.act !== 'dangle') { S.act = 'roll'; S.until = t + 0.2; }
    } else if (S.act === 'roll') S.until = 0;
    if ((view === 'roam' || view === 'close') && !rolling) heading = 0;   // stopped on the page: wheel square to the screen again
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
      case 'excited': { const ph = (t - S.t0) * 12; lift = Math.abs(Math.sin(ph)) * 0.08; armUp = 1.3 + Math.sin(ph) * 0.4; wave = Math.sin(ph) * 0.3; spin = Math.sin(ph * 0.25) * 0.5; eyeGlow = 1.9; lidTarget = 0; tilt = 0.08; break; }
      case 'worried': { S.lookAt.set(Math.sin(t * 4.5) * 0.75, 0.1); spread = -0.32; armUp = 0.3 + Math.sin(t * 9) * 0.08; sway = Math.sin(t * 11) * 0.015; tilt = 0.28; lidTarget = 0.22; cock = -0.08; eyeGlow = 1.0; nod = 0.08; break; }
      case 'celebrate': { const h = Math.abs(Math.sin(Math.PI * k * 2)); spin = ease(k) * Math.PI * 4; lift = h * 0.2; armUp = 1.8; wave = Math.sin(t * 12) * 0.5; eyeGlow = 2; lidTarget = 0; tilt = 0.08; break; }
      case 'walk': { bot.root.position.lerpVectors(S.from, S.to, ease(k)); const d = new THREE.Vector3().subVectors(S.to, S.from); if (d.lengthSq() > 1e-4) yaw = Math.atan2(d.x, d.z); break; }
      case 'sit': sit = 0.4; lidTarget = 0.25; break;
      case 'sleep': sit = 1; lidTarget = 1; eyeGlow = 0.1; break;
      case 'slump': sit = 0.6; lidTarget = 0.34; tilt = 0.24; sway = Math.sin(t * 0.7) * 0.03; break;
      case 'tap': lidTarget = 0.35; tilt = -0.2; armUp = Math.max(0, Math.sin(t * 7)) * 0.35; break;     // strict: one pincer taps, eyes narrowed at you
      case 'gaze': yaw = Math.PI; break;
      case 'hop': { const h = Math.sin(Math.PI * k); lift = h * 0.22; spin = ease(k) * Math.PI * 2; armUp = h * 1.6; lidTarget = 0; break; }
      case 'dance': { const ph = (t - S.t0) * 7; lift = Math.abs(Math.sin(ph)) * 0.04; sway = Math.sin(ph) * 0.14; spin = Math.sin(ph * 0.5) * 0.8; armUp = 1.2; wave = Math.sin(ph * 2) * 0.5; break; }
      case 'pace': { const ph = (t - S.t0) * 0.9; bot.root.position.set(S.from.x + Math.sin(ph) * 0.4, 0, S.from.z); yaw = Math.cos(ph) > 0 ? Math.PI / 2 : -Math.PI / 2; break; }
      case 'wake': { lidTarget = k < 0.4 ? 1 - k / 0.4 : 0.03; lift = k > 0.5 ? Math.sin(Math.PI * (k - 0.5) / 0.5) * 0.12 : 0; armUp = k > 0.5 ? 1.4 : 0; break; }
      case 'wave': armR = 2.3; wave = Math.sin(t * 14) * 0.35; lidTarget = 0.2; break;
      case 'find': { const h = ease(clamp(k * 5)) * ease(clamp((1 - k) * 5)); sit = h * 0.35; cock = h * 0.12; lidTarget = 0; tilt = 0.06; break; }   // loupe down, leaning in: he has something to show you
      case 'point': lidTarget = 0.03; cock = 0.05; break;                                                                                  // arm out toward what he looks at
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
    if (Q) { lift = Q.lift; spin = Q.spin; sit = Q.sit; nod = Q.nod; lidTarget = Q.lid; tilt = 0.1; eyeGlow = 1.3; if (Q.wave) { armR = 2.3 * Q.wave; wave = Math.sin(t * 13) * 0.35 * Q.wave; } }
    if (S.enter) {   // rolling into his workshop: whatever else he starts meanwhile, he still arrives
      const E = S.enter, e = clamp((t - E.t0) / E.dur); bot.root.position.lerpVectors(E.from, room.home, ease(e)); yaw = Math.atan2(room.home.x - E.from.x, room.home.z - E.from.z);
      if (e >= 1) { S.enter = null; S.hold = false; yaw = null; }
    }
    if (t < S.talkUntil) { talk = Math.sin(t * 9) * 0.5 + 0.5; wave = Math.max(wave, Math.sin(t * 4) * 0.35); }
    // rolling: the wheel turns with the distance travelled; he leans into speed and keeps balancing when still
    const moved = new THREE.Vector3().subVectors(bot.root.position, lastPos); lastPos.copy(bot.root.position);
    const speed = moved.length() / Math.max(dt, 1e-3);
    if (yaw != null && S.act !== 'gaze') heading = yaw;
    else if (S.act !== 'gaze') heading = clamp(Math.atan2(Math.sin(heading), Math.cos(heading)), -1.3, 1.3);   // done at the window: turn back far enough to face you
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
    let face = (S.act === 'gaze' ? Math.PI : camYaw) - bot.root.rotation.y + S.look.x * 0.6 + (Q ? Q.turn : 0);
    face = Math.atan2(Math.sin(face), Math.cos(face)); face = clamp(face, -1.6, 1.6);
    if (S.act === 'walk' || S.act === 'pace' || S.act === 'roll') face *= 0.5;
    bot.upper.rotation.y = lerp(bot.upper.rotation.y, face + spin, Math.min(1, dt * 5));
    // eyes: pods tilt with mood, lids close for blinks and sleep, iris glow pulses as he talks
    const following = t < S.follow.until && S.act !== 'boot' && S.act !== 'sleep' && S.act !== 'worried';
    if (following && host) {   // his eyes and head go to the finger: where it is on screen against where his head is
      bot.head.getWorldPosition(headPt); headPt.project(camera);
      const r = canvas.getBoundingClientRect(), hx = r.left + (headPt.x + 1) / 2 * r.width, hy = r.top + (1 - headPt.y) / 2 * r.height;
      S.lookAt.set(clamp((S.follow.x - hx) / (innerWidth * 0.45), -1, 1), clamp((S.follow.y - hy) / (innerHeight * 0.5), -0.8, 0.8));
    }
    if (t > S.nextBlink) { S.blink = t; S.nextBlink = t + 2.5 + Math.random() * 4; if (!following && !S.script && S.act !== 'point' && Math.random() < 0.4) S.lookAt.set((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.3); }
    S.look.lerp(S.lookAt, Math.min(1, dt * 3));
    const blink = S.blink && t - S.blink < 0.16 ? 1 - Math.abs((t - S.blink) / 0.08 - 1) : 0;
    // every number of the pose eases toward where this moment wants it (torque-body.js bends him)
    const up = clamp(armUp / 1.7), hug = clamp(-spread / 0.35), out = Math.max(0, spread), low = S.mood === 'low' ? 1 : 0, eager = S.act === 'excited' || S.act === 'celebrate' || S.act === 'dance' || S.act === 'hop';
    const W = { ...REST, open: 0.95 - lidTarget * 0.95, tilt: 0.1 + tilt, smile: eager ? 0.5 : S.mood === 'full' ? 0.12 : 0, gx: S.look.x * 0.8, gy: clamp(-S.look.y * 1.3 + 0.08, -0.8, 0.8),
      hx: S.look.y * 0.35 + S.sitting * 0.24 + low * 0.05 + nod - talk * 0.04, hy: S.look.x * 0.22, hz: 0.05 + Math.sin(t * 0.8) * 0.03 + cock, lift: -S.sitting * 0.015,
      glow: clamp(eyeGlow * 0.85, 0.06, 1.12), ring: pend ? 0.55 + Math.sin(t * 2.6) * 0.45 : eager ? 0.8 : REST.ring };
    const side = (n, w) => { const u = clamp(up + w); return { [n + 'x']: lerp(0.12, 0.05, u) - hug * 0.3, [n + 'z']: 0.1 + u * 2.15 + out * 0.8 + (u > 0.3 ? w * 0.6 : 0), [n + 'e']: lerp(-1.5, -0.2, u) - hug * 0.3, [n + 'i']: lerp(0.75, 0, u) + hug * 0.35 }; };
    Object.assign(W, side('l', 0), side('r', (armR + wave * (armUp || armR ? 0.6 : 0.25)) / 2.2));
    if (S.act === 'work') Object.assign(W, { lx: -0.35, lz: -0.02, le: -1.15 + (S.workArm || 0) * 0.4, li: 0.35, rx: -0.4, rz: -0.02, re: -1.1 + wave * 0.5, ri: 0.35 + Math.sin(t * 5) * 0.05, ring: 0.8, gy: -0.5, gx: 0 });
    if (S.act === 'find') Object.assign(W, { lx: -0.6, lz: 0.05, le: -1.55, li: 0.35, loupe: k > 0.12 && k < 0.9 ? 1 : 0, ring: 1.2, dR: 0.05 });
    if (S.act === 'point') Object.assign(W, S.look.x <= 0 ? { lx: -0.15, lz: 1.35, le: -0.1, li: 0 } : { rx: -0.15, rz: 1.35, re: -0.1, ri: 0 });
    if (S.act === 'sleep') W.ring = 0;
    if (Q) Object.assign(W, Q.W);
    if (S.script) Object.assign(W, S.script);
    const quick = { open: 16, glow: 6, ring: 6, tilt: 5, smile: 6, loupe: 7, read: 9, gx: 10, gy: 10, hx: 9, hy: 9, hz: 6, ...(Q && Q.fast ? { lx: 18, lz: 18, le: 18, li: 18, rx: 18, rz: 18, re: 18, ri: 18 } : {}) };
    for (const n in W) P[n] = lerp(P[n], W[n], Math.min(1, dt * (quick[n] || 8)));
    applyPose(bot, P); bot.eyeLight.intensity = P.ring * 0.05;
    { const L = bot.arms[0].hand.userData, D = bot.arms[1].hand.userData, busy = S.act === 'work'; L.part.visible = busy || S.act === 'find'; D.bit.visible = busy || !!(Q && Q.driver); D.cup.visible = S.act === 'trophy'; if (busy) bot.arms[0].hand.rotation.y = Math.sin(t * 1.7) * 0.4; }
    if (room.flag.visible) room.penM.rotation.y = Math.sin(t * 3) * 0.25;
    room.blob.position.x = bot.root.position.x; room.blob.position.z = bot.root.position.z; room.blob.material.opacity = 1 - Math.min(0.6, bot.root.position.y * 2.5);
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

  const doorAt = (side, aspect) => new THREE.Vector3(side * (1.25 * Math.max(1.2, aspect) + 0.5), 0, 0.4);
  const ENTER = 1.9;   // seconds from the side of the room to his rug
  const FACE = 1.05;   // his eyes' height, in metres
  // The camera for a view and a host size. roam: just him, close, following him, with room around him for hops and arms.
  const tmpCam = new THREE.PerspectiveCamera(30, 1, 0.1, 40), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // close: driven by torque-close.js. C.x, C.y: where his face is on screen (px); C.ppu: px per metre there; C.k: 0 as seen on the page .. 1 eye to eye.
  function camFor(v, w, h, p, cam) {
    cam.aspect = Math.max(1, w) / Math.max(1, h); cam.updateProjectionMatrix();
    if (v === 'close') {
      const C = S.close, dist = h / (2 * C.ppu * Math.tan(cam.fov * Math.PI / 360)), dir = V3(lerp(0.12, 0.04, C.k), lerp(0.2, 0.03, C.k), 1).normalize();
      cam.position.copy(V3(p.x, FACE, p.z)).addScaledVector(dir, dist); cam.lookAt(p.x, FACE, p.z); cam.rotateZ(C.roll || 0);
      cam.setViewOffset(w, h, w / 2 - C.x, h / 2 - C.y, w, h); cam.updateMatrixWorld(); return dist;
    }
    if (cam.view && cam.view.enabled) cam.clearViewOffset();
    const close = v === 'focus', roam = v === 'roam', shopCam = v === 'room', fit = Math.max(1, (roam ? 0.8 : close ? 0.85 : 1.2) / cam.aspect);
    const look = roam ? V3(p.x, 0.75, p.z) : close ? V3(room.home.x, 0.95, room.home.z) : V3(0.06, 1.14, -0.3);
    const dir = V3((shopCam || roam ? 0.12 : 0.15) + S.tilt.x * (shopCam ? 0.2 : 0.35), (roam ? 0.2 : close ? 0.18 : 0.16) + S.tilt.y * (shopCam ? 0.1 : 0.18), 1).normalize();
    const dist = (roam ? 4.4 : close ? 3.8 : 5.35) * fit;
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
    if (view === 'room') { workshop(); lampOn = lerp(lampOn, S.act === 'sleep' ? 0 : 1, Math.min(1, dt * 2.5)); shop.dim(lampOn, sky.night); }   // lights off while he sleeps
    if (xmas.group.visible) for (let i = 0; i < xmas.bulbs.length; i++) xmas.bulbs[i].emissiveIntensity = 0.5 + 1.1 * (0.5 + 0.5 * Math.sin(ms / 1000 * (0.9 + (i % 5) * 0.23) + i * 1.7)) ** 2;
    const dist = camFor(view, host.clientWidth, host.clientHeight, bot.root.position, camera);
    S.pxPerUnit = host.clientHeight / (2 * dist * Math.tan((camera.fov * Math.PI) / 360));
    if (view === 'room' && ms - wxT > 80) { wxT = ms; drawWeather(paneOf(), sky, now()); }
    pose(dt); relight(dt);
    const flagOn = room.flag.visible; if (roam || view === 'close') room.flag.visible = false;
    draw();
    room.flag.visible = flagOn;
    placeTalk();
  }
  // Speech, in three steps. He moves first: with something to say he leans in, loupe down, and his ring lights breathe.
  // A tap opens a glass capsule with one line and at most one button; a tap on the capsule opens the whole of it.
  // Jokes need no buttons, so they are captions: plain words beside him over the footage, gone by themselves.
  const talkBox = document.createElement('div'); talkBox.className = 'tq-say2'; talkBox.hidden = true; talkBox.setAttribute('role', 'status');
  talkBox.innerHTML = '<div class="tq-say2-in"><p class="tq-t"></p><div class="tq-more"><div><p class="tq-rest"></p><div class="tq-acts"></div></div></div></div>';
  (document.getElementById('app') || document.body).appendChild(talkBox);
  let talkUntil = 0;
  const headPt = new THREE.Vector3(), part = (q) => talkBox.querySelector(q);
  function hideTalk() { if (talkBox.hidden || talkBox.classList.contains('bye')) return; talkBox.classList.add('bye'); setTimeout(() => { if (talkBox.classList.contains('bye')) { talkBox.hidden = true; talkBox.classList.remove('bye'); } }, 260); }
  // The mark is an unseen button over his head, for the keyboard and screen readers; the eye sees only him.
  const mark = document.createElement('button'); mark.className = 'tq-badge'; mark.hidden = true; mark.type = 'button'; mark.setAttribute('aria-label', 'Torque has something to say');
  (document.getElementById('app') || document.body).appendChild(mark);
  let pend = null, pendUntil = 0, nudgeAt = 0;
  const headAt = (dy) => { bot.head.getWorldPosition(headPt); headPt.y += dy; headPt.project(camera); const r = canvas.getBoundingClientRect(); return { r, x: r.left + (headPt.x + 1) / 2 * r.width, y: r.top + (1 - headPt.y) / 2 * r.height }; };
  function placeMark() {
    if (!pend) return;
    if (now() > pendUntil || !host) { pend = null; mark.hidden = true; return; }
    if (now() > nudgeAt && (S.act === 'idle' || S.act === null)) { nudgeAt = now() + 14 + Math.random() * 8; start('find', 3.2); }   // reminds you by leaning in, not by a dot
    const h = headAt(0); mark.style.setProperty('--bx', clamp(h.x - 22, 0, innerWidth - 44).toFixed(1) + 'px'); mark.style.setProperty('--by', clamp(h.y - 22, 0, innerHeight - 44).toFixed(1) + 'px');
  }
  function placeTalk() {
    placeMark();
    if (talkBox.hidden) return;
    if (now() > talkUntil || !host) return hideTalk();
    const h = headAt(0.24), bw = talkBox.offsetWidth, bh = talkBox.offsetHeight;
    if (!h.r.width || h.r.bottom < 0 || h.r.top > innerHeight) { talkBox.style.visibility = 'hidden'; return; }
    talkBox.style.visibility = '';
    const below = h.y - bh - 10 < 10, left = clamp(h.x - bw / 2, 12, Math.max(12, innerWidth - bw - 12));
    const top = below ? Math.min(innerHeight - bh - 10, h.y + (S.pxPerUnit || 60) * 1.6) : h.y - bh - 10;
    talkBox.style.setProperty('--bx', left.toFixed(1) + 'px'); talkBox.style.setProperty('--by', top.toFixed(1) + 'px');
    talkBox.style.setProperty('--tx', clamp(h.x - left, 16, bw - 16).toFixed(1) + 'px'); talkBox.classList.toggle('below', below); talkBox.classList.toggle('sideR', h.x > innerWidth / 2);
  }
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function show(text, act = '', opt = {}) {
    if (!host || !text) return;
    pend = null; mark.hidden = true;
    const said = sentences(text), n = text.split(/\s+/).length, cap = !!opt.caption, tmp = document.createElement('div'); tmp.innerHTML = act;
    const acts = [...tmp.children], one = said.length === 1 && acts.length < 2;            // it all fits the capsule
    talkBox.className = `tq-say2 ${cap ? 'cap' : 'pill'}${one || cap ? '' : ' folds'}${!cap && acts.length && one ? ' has-act' : ''}`;
    // a caption arrives a sentence at a time, like a subtitle; the last one of a joke waits a beat
    part('.tq-t').innerHTML = cap ? said.map((x, i) => `<span style="--d:${(i * 0.9 + (i && i === said.length - 1 ? 0.7 : 0)).toFixed(2)}s">${esc(x)}</span>`).join(' ') : esc(said[0]);
    part('.tq-rest').textContent = cap ? '' : said.slice(1).join(' '); part('.tq-acts').replaceChildren(...(cap ? [] : acts));
    talkBox.setAttribute('aria-expanded', String(one));
    if (cap || one) talkBox.removeAttribute('aria-expanded');
    talkUntil = now() + (cap ? 5 + n * 0.42 : acts.length || !one ? 16 : clamp(2.4 + n * 0.38, 4.5, 12));
    talkBox.hidden = false; void talkBox.offsetWidth; talkBox.classList.add('in');
    if (opt.onOpen) opt.onOpen();
    S.talkUntil = now() + 2.2; placeTalk();
  }
  // say(): quiet by default (he moves, and waits for a tap). open: he was asked, or it is a question, so the words come at once.
  // opt.caption: a joke. opt.close: called instead of the capsule when he is tapped (a close-up). opt.onOpen: runs once the words are on screen.
  function say(text, act = '', kind = 'info', open = false, opt = {}) {
    if (!host || !text) return;
    if (open) return opt.close ? opt.close() : show(text, act, opt);
    pend = { text, act, opt }; pendUntil = now() + 120; nudgeAt = now() + 9; mark.hidden = false; placeMark();
    if (kind !== 'alert' && kind !== 'cheer') start('find', 3.2);
  }
  function openSpeech() { if (!pend) return false; const p = pend; pend = null; mark.hidden = true; if (p.opt.close) p.opt.close(); else show(p.text, p.act, p.opt); return true; }
  mark.addEventListener('click', (e) => { e.stopPropagation(); openSpeech(); });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.tq-say2 button')) talkUntil = 0; }, true);
  talkBox.addEventListener('click', (e) => {
    if (e.target.closest('button, a')) return;
    if (!talkBox.classList.contains('folds') || talkBox.classList.contains('open')) { talkUntil = 0; return; }
    talkBox.classList.add('open'); talkBox.setAttribute('aria-expanded', 'true'); talkUntil = now() + 14 + part('.tq-rest').textContent.split(/\s+/).length * 0.45;
  });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let onTap = null;
  function hit(x, y) {
    const r = canvas.getBoundingClientRect(); if (!r.width) return false;
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
    return ray.intersectObject(bot.root, true).length > 0;
  }
  function tapped() {
    if (unpack) return;   // his hands are full
    if (S.act === 'sleep' || S.sitting > 0.9) { start('wake', 1.6); if (onTap) setTimeout(onTap, 1300); return; }
    if (onTap) onTap(); else start('hop', 0.9);
  }
  // a thing in his room was tapped: he turns to it and says where it came from
  let onThing = null;
  function touched() {
    if (unpack) return;
    if (parcel && parcel.there && parcel.under(ray.ray)) return show('The parcel my new hat came in');
    const p = shop && shop.pick(ray.ray), line = p && onThing && onThing(p.kind, p.x); if (!line) return;
    if (S.act === 'sleep') start('wake', 1.6);
    else if (S.act !== 'work' && !S.enter) { const dx = p.at.x - bot.root.position.x; start('point', 2.6); S.follow.until = 0; S.lookAt.set(clamp(dx, -1, 1), clamp((FACE - p.at.y) * 0.8, -0.8, 0.8)); S.look.x = Math.sign(dx) * 0.05; }
    show(line);
  }
  canvas.addEventListener('click', (e) => {
    if (view === 'roam' || view === 'close') return;   // on the page, roam.js handles taps and drags
    const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (unpack) return;
    if (!ray.intersectObject(bot.root, true).length) return view === 'room' && touched();
    if (S.act === 'sleep' || S.sitting > 0.9) { start('wake', 1.6); if (onTap) setTimeout(onTap, 1300); return; }
    if (onTap) onTap(); else start('hop', 0.9);
  });
  let sizeW = 0, sizeH = 0;
  const ro = null;   // sizes are followed in frame()
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); }) : null;
  function attach(el, which) {
    if (view === 'room' && (!el || (which && which !== 'room'))) dropParcel();
    if (S.enter && (!el || (which && which !== 'room'))) { S.enter = null; S.hold = false; bot.root.position.copy(room.home); lastPos.copy(room.home); }   // called away on his way in
    if (!el) { host = null; return; }
    if (view === 'room' && host && host !== el && host.isConnected && which !== 'room') { const old = host; host = null; still(old); }   // he leaves; the room stays
    if (which === 'room') stillEl = null;
    if (canvas.parentNode !== el) el.appendChild(canvas);
    const moving = host !== el;
    host = el; view = which || 'room'; stage(view === 'room'); if (view === 'room') relight(9);
    if (moving && ro) { ro.disconnect(); ro.observe(el); }   // the balloon is shared, so an unfinished sentence simply carries on
    const r = el.getBoundingClientRect(); renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false); sizeW = el.clientWidth; sizeH = el.clientHeight;
    camera.aspect = Math.max(1, r.width) / Math.max(1, r.height); camera.updateProjectionMatrix();
    if (io) { io.disconnect(); io.observe(el); }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function swapHat() {
    item?.removeFromParent(); const it = ITEMS[itemKey]; item = it ? (made[itemKey] ||= it.make(bot.M)) : null;
    if (item) (it.on === 'head' ? bot.crown : bot.hat).add(item); dress();
  }
  // Puts an earned hat on, or takes it off with ''. If he is free he turns round and it is there when he faces you again.
  function putOn(key) {
    if (key === itemKey || unpack) return;
    const free = itemKey !== null && (S.act === 'idle' || S.act === 'sit') && !S.hold && !S.enter && !S.work && !S.night && view !== 'close';
    itemKey = key;
    if (free) { start('show', 1.8); setTimeout(swapHat, 750); } else swapHat();
  }
  // an earned hat always wins the slot; the Santa hat only fills an empty one
  function dress() {
    if (santa) { bot.hat.remove(santa); santa = null; }
    if (holiday && !item) { santa = santaHat(); bot.hat.add(santa); }
    wrap.visible = holiday;
    xmas.group.visible = holiday && view === 'room';
    if (stillEl) still(stillEl);
  }
  return {
    attach,
    holiday(on) { holiday = !!on; dress(); },
    set({ wear: w0, charge, night, exam, hat = '', phase, sky: wx, work }) {
      S.charge = clamp(charge ?? S.charge); S.mood = S.charge >= 0.7 ? 'full' : S.charge >= 0.35 ? 'steady' : 'low';
      if (night !== S.night) { S.night = night; S.act = null; }
      S.exam = !!exam; if (w0 != null) setWear(w0);
      sky = { ...(wx || {}), night: phase === 'night' || phase === 'dusk' }; S.sky = sky;
      const w = work && work.start ? { start: work.start, planned: work.planned || 25 } : null;
      if (w && !S.work) S.act = null;   // a block starting interrupts whatever he was doing; a block ending lets him celebrate
      S.work = w;
      putOn(hat);
    },
    // a hat waiting to be unpacked, or null. ready(): the page is free for it. onOpen(key): it is on his head.
    parcel(p) { if (!p) due = null; else if (!unpack && !(due && due.key === p.key)) { due = p; dueAt = now() + 0.9; } },
    get unpacking() { return unpack ? unpack.t : -1; },
    react(ev) {
      if (ev === 'open') start('wake', 1.6);
      if (ev === 'done') start('hop', 0.9);
      if (ev === 'item') start('show', 1.8);
      if (ev === 'talk') S.talkUntil = now() + 2.4;
    },
    say, openSpeech, hush() { pend = null; mark.hidden = true; hideTalk(); }, quiet: hideTalk, get pending() { return !!pend && now() < pendUntil; },
    work(w) { if (w && !S.work) S.act = null; S.work = w && w.start ? { start: w.start, planned: w.planned || 25 } : null; },
    // the footage behind him: a url of its still
    light(url) {
      if (!url || url === shotUrl) return; shotUrl = url; const im = new Image();
      im.onload = () => { if (url !== shotUrl) return; const c = document.createElement('canvas'); c.width = 36; c.height = 64; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 36, 64); shot = lightFrom(g.getImageData(0, 0, 36, 64).data, 36, 64); };
      im.src = url;
    },
    // the close-up (torque-close.js): the camera, a scripted pose on top of his own, and what his lenses show
    closeCam(c) { S.close = c; }, script(p) { S.script = p; }, readout(i, big, small, color) { setReadout(bot, i, big, small, color); },
    flag(on) { if (on && !room.flag.visible && S.act !== 'sleep') start('plant', 1.6); else room.flag.visible = !!on; },
    emote(kind) { const d = { trophy: 3, hop: 0.9, dance: 3, wave: 1.6, nod: 1.1, shrug: 1.2, spin: 1.1, tap: 2.5, slump: 2.5, shiver: 2.4, shade: 2.2, wipe: 2.6, find: 3.2, point: 2.6, yawn: 2.8, excited: 2.2, worried: 3, celebrate: 2.2 }[kind]; if (d) start(kind, d); },
    onTap(fn) { onTap = fn; }, get entering() { return !!S.enter; },
    get built() { return !!shop; },
    // the workshop: what it holds, what is said about a thing in it, and its picture on the page while he is out
    traces(t) { const k = JSON.stringify(t); if (k === tracesKey) return; tracesKey = k; traces = t; if (view === 'room' && host) workshop(); else if (stillEl && stillEl.isConnected) still(stillEl); }, onThing(fn) { onThing = fn; }, still,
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
    // where he comes into a room host on screen: just out of frame on that side (-1 left, 1 right)
    roomDoor(el, side) {
      const r = el.getBoundingClientRect(), q = projectIn('room', r.width, r.height, doorAt(side, r.width / r.height), room.home);
      return { x: r.left + q.x, y: r.top + q.y, ppu: q.ppu };
    },
    cue(name, side = 1) {
      if (name === 'asleep') { bot.root.position.copy(room.home); lastPos.copy(room.home); S.sitting = 1; P.open = 0; P.glow = 0.06; P.ring = 0; S.hold = true; start('sleep', 99); }
      if (name === 'boot') { S.hold = true; start('boot', 2.4); }
      if (name === 'enter') { const from = doorAt(side, host.clientWidth / Math.max(1, host.clientHeight)); S.hold = true; bot.root.position.copy(from); lastPos.copy(from); bot.root.rotation.y = heading = -side * Math.PI / 2; S.act = null; S.enter = { from, t0: now(), dur: ENTER }; }
      if (name === 'home') { S.hold = false; S.enter = null; S.then = null; bot.root.position.copy(room.home); lastPos.copy(room.home); S.act = null; }
      if (name === 'free') { S.hold = false; if (S.act === 'sleep' && !S.night) S.act = null; }
      if (name === 'dangle') start('dangle', 1);
      if (name === 'land') start('hop', 0.7);
    },
  };
}
