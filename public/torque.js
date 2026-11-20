// Torque: Vlad's workshop companion, drawn live in 3D (three.js). A small orange voxel bot with one big eye, a
// pliers-jaw, two waddling legs and an antenna that shows his charge. He lives in a mostly empty room with a charging
// pad by a frosty window and a warm floor lamp. Behaviour is a small state machine: mood comes from charge
// (full / steady / low), night puts him to sleep on the pad, an assessment soon makes him pace, events make him react.
// One renderer and one canvas for the whole app: the canvas moves between the Today card and the Progress room.

import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const C = { orange: 0xe2661f, dark: 0x1d1d22, steel: 0xa9adb3, eye: 0x63dcff, wood: 0x6b4026, wall: 0x2b231d, rug: 0x7a2f1f, amber: 0xffa63a };
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- textures drawn in code (no image files)
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const floorTex = () => canvasTex(512, 512, (g, w, h) => {
  for (let i = 0; i < 8; i++) {
    const y = (i * h) / 8, base = 92 + ((i * 37) % 18);
    g.fillStyle = `rgb(${base + 20},${base - 18},${base - 52})`; g.fillRect(0, y, w, h / 8);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(40,20,8,${0.05 + Math.random() * 0.06})`; g.fillRect(Math.random() * w, y + Math.random() * h / 8, 40 + Math.random() * 120, 1.5); }
    g.fillStyle = 'rgba(20,10,4,.55)'; g.fillRect(0, y, w, 2); g.fillRect(((i * 173) % w), y, 2, h / 8);
  }
});
const glassTex = (night) => canvasTex(256, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  if (night) { gr.addColorStop(0, '#0b1230'); gr.addColorStop(1, '#22305a'); } else { gr.addColorStop(0, '#9cc4e8'); gr.addColorStop(1, '#e6eef5'); }
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = night ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.9)';
  for (let i = 0; i < 46; i++) { const s = 2 + (i % 3); g.fillRect((i * 97) % w, (i * 53) % h, s, s); }
  const fr = g.createLinearGradient(0, h * 0.7, 0, h); fr.addColorStop(0, 'rgba(255,255,255,0)'); fr.addColorStop(1, 'rgba(240,248,255,.8)');
  g.fillStyle = fr; g.fillRect(0, 0, w, h);   // frost along the bottom of the pane
});
const rugTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#7a2f1f'; g.fillRect(0, 0, w, h);
  for (let r = 120; r > 10; r -= 22) { g.strokeStyle = r % 44 ? 'rgba(240,190,120,.35)' : 'rgba(30,10,6,.35)'; g.lineWidth = 7; g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); }
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
});

// ---------------------------------------------------------------- scene pieces
function std(color, rough = 0.5, metal = 0, extra = {}) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); }
function box(w, h, d, mat, r = 0.02) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
function at(o, x, y, z) { o.position.set(x, y, z); return o; }

function buildRoom(scene) {
  const room = new THREE.Group(); scene.add(room);
  const ft = floorTex(); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(2, 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), std(0xffffff, 0.62, 0, { map: ft })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; room.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), std(C.wall, 0.9)); at(wall, 0, 2.5, -1.8); wall.receiveShadow = true; room.add(wall);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), std(0x251e19, 0.9)); side.rotation.y = Math.PI / 2; at(side, -3.2, 2.5, 1.5); side.receiveShadow = true; room.add(side);
  room.add(at(box(9, 0.14, 0.06, std(0x1a1512, 0.7), 0.01), 0, 0.07, -1.77));                     // skirting board
  // window with frost and snow
  const win = new THREE.Group(); at(win, -0.9, 1.75, -1.76); room.add(win);
  const fm = std(0x3b2a1e, 0.6);
  win.add(at(box(1.5, 0.08, 0.1, fm), 0, 0.62, 0.02), at(box(1.5, 0.08, 0.1, fm), 0, -0.62, 0.02), at(box(0.08, 1.32, 0.1, fm), -0.71, 0, 0.02), at(box(0.08, 1.32, 0.1, fm), 0.71, 0, 0.02), at(box(0.05, 1.2, 0.06, fm), 0, 0, 0.03));
  win.add(at(box(1.66, 0.07, 0.24, std(0x4a3626, 0.6)), 0, -0.68, 0.1));                         // sill
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.18), new THREE.MeshBasicMaterial({ map: glassTex(true) })); at(glass, 0, 0, 0.0); win.add(glass);
  // floor lamp, warm
  const lamp = new THREE.Group(); at(lamp, 2.15, 0, -1.2); room.add(lamp);
  lamp.add(at(box(0.36, 0.05, 0.36, std(C.dark, 0.5, 0.4), 0.02), 0, 0.025, 0), at(box(0.04, 1.7, 0.04, std(C.dark, 0.4, 0.6), 0.01), 0, 0.9, 0));
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 0.34, 28, 1, true), std(0xf1d9b0, 0.8, 0, { side: THREE.DoubleSide, emissive: 0xffb860, emissiveIntensity: 0.9 }));
  at(shade, 0, 1.82, 0); lamp.add(shade);
  // rug and the charging pad: his favourite spot
  const rug = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), std(0xffffff, 0.95, 0, { map: rugTex() })); rug.rotation.x = -Math.PI / 2; at(rug, 1.05, 0.004, -0.2); rug.receiveShadow = true; room.add(rug);
  const pad = new THREE.Group(); at(pad, 1.05, 0, -0.2); room.add(pad);
  pad.add(at(box(0.62, 0.05, 0.62, std(0x24242a, 0.45, 0.3), 0.025), 0, 0.03, 0));
  const ringMat = std(C.amber, 0.3, 0, { emissive: C.amber, emissiveIntensity: 1.6 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 8, 48), ringMat); ring.rotation.x = -Math.PI / 2; at(ring, 0, 0.058, 0); pad.add(ring);
  // light
  scene.add(new THREE.HemisphereLight(0xffe8cf, 0x2a1d14, 0.55));
  const lampLight = new THREE.SpotLight(0xffb15e, 24, 7, 1.15, 0.65, 1.6); at(lampLight, 2.0, 1.85, -1.1); lampLight.target.position.set(0.6, 0, 0);
  lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.0004; lampLight.shadow.radius = 4; scene.add(lampLight, lampLight.target);
  const winLight = new THREE.SpotLight(0x8fb4ff, 7, 6, 0.9, 0.9, 1.5); at(winLight, -0.9, 1.9, -1.2); winLight.target.position.set(0, 0, 0.8); scene.add(winLight, winLight.target);
  const fill = new THREE.DirectionalLight(0xffe2c4, 0.6); at(fill, 2.5, 3, 4); scene.add(fill);
  return { glass, ringMat, pad: new THREE.Vector3(1.05, 0, -0.2), window: new THREE.Vector3(-0.9, 0, -1.05), center: new THREE.Vector3(0.1, 0, 0.55) };
}

// ---------------------------------------------------------------- Torque himself
function buildBot() {
  const M = { orange: std(C.orange, 0.36, 0.05, { envMapIntensity: 0.6 }), dark: std(C.dark, 0.5, 0.2), steel: std(C.steel, 0.28, 0.9), eye: std(0x1a6f8a, 0.2, 0, { emissive: C.eye, emissiveIntensity: 1.0 }), white: std(0xffffff, 0.2, 0, { emissive: 0xffffff, emissiveIntensity: 1.2 }), bulb: std(C.amber, 0.3, 0, { emissive: C.amber, emissiveIntensity: 2 }) };
  const root = new THREE.Group(), hip = new THREE.Group(); root.add(hip);
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); at(leg, s * 0.16, 0.36, 0); hip.add(leg);
    leg.add(at(box(0.11, 0.3, 0.11, M.dark, 0.03), 0, -0.15, 0));
    leg.add(at(box(0.2, 0.07, 0.27, M.steel, 0.025), 0, -0.325, 0.045));
    legs.push(leg);
  }
  const body = new THREE.Group(); at(body, 0, 0.36, 0); hip.add(body);
  const head = new THREE.Group(); body.add(head);
  head.add(at(box(0.74, 0.6, 0.62, M.orange, 0.09), 0, 0.33, 0));                       // the shell: head and body in one
  head.add(at(box(0.56, 0.32, 0.04, M.dark, 0.05), 0, 0.42, 0.31));                    // face plate
  const eye = at(box(0.22, 0.2, 0.03, M.eye, 0.05), 0, 0.43, 0.335); head.add(eye);
  const glint = at(box(0.05, 0.05, 0.01, M.white, 0.012), -0.05, 0.48, 0.353); head.add(glint);
  const lid = at(box(0.26, 0.22, 0.03, M.orange, 0.05), 0, 0.56, 0.342); lid.scale.y = 0.05; head.add(lid);    // eyelid: scales down over the eye
  const eyeLight = new THREE.PointLight(C.eye, 0.35, 1.2, 2); at(eyeLight, 0, 0.43, 0.5); head.add(eyeLight);
  // the pliers-jaw: hinged at the back, with serrated grip teeth
  const jaw = new THREE.Group(); at(jaw, 0, 0.13, 0.12); head.add(jaw);
  jaw.add(at(box(0.44, 0.07, 0.32, M.steel, 0.025), 0, 0, 0.14));
  for (let i = 0; i < 6; i++) jaw.add(at(box(0.035, 0.03, 0.03, M.steel, 0.008), -0.17 + i * 0.068, 0.045, 0.28));
  head.add(at(box(0.44, 0.05, 0.12, M.steel, 0.02), 0, 0.19, 0.31));                   // upper jaw lip
  // antenna with a charge bulb, and a battery pack on the back with three charge cells
  head.add(at(box(0.03, 0.18, 0.03, M.dark, 0.01), 0.18, 0.71, -0.05));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), M.bulb); at(bulb, 0.18, 0.81, -0.05); head.add(bulb);
  head.add(at(box(0.36, 0.3, 0.1, M.dark, 0.04), 0, 0.33, -0.35));
  const cells = [0, 1, 2].map((i) => { const m = at(box(0.07, 0.06, 0.02, std(0x55ff99, 0.3, 0, { emissive: 0x55ff99, emissiveIntensity: 1.5 }), 0.01), -0.1 + i * 0.1, 0.33, -0.405); head.add(m); return m; });
  const hat = new THREE.Group(); at(hat, 0, 0.63, 0); head.add(hat);
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { root, hip, body, head, legs, eye, lid, jaw, bulb, cells, hat, eyeLight, M };
}

// Monthly items: unlocked by reaching the month's study target, worn for that month only.
export const ITEMS = {
  '2026-11': { name: 'Climber\'s polka-dot cap', make: (M) => {
    const g = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(0xfafafa, 0.6)); cap.scale.set(1.25, 0.6, 1.15); g.add(cap);
    const brim = at(box(0.36, 0.025, 0.2, std(0xfafafa, 0.6), 0.01), 0, 0.01, 0.36); g.add(brim);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, r = 0.2 + (i % 2) * 0.06; const d = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), std(0xd91f26, 0.5)); at(d, Math.cos(a) * r * 1.2, 0.07 + (i % 2) * 0.05, Math.sin(a) * r * 1.1); d.scale.y = 0.35; g.add(d); }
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
export const itemOf = (month) => ITEMS[month] || ITEMS[Object.keys(ITEMS).sort().filter((k) => k <= month).pop()] || ITEMS['2026-11'];

// ---------------------------------------------------------------- the live companion
let T = null;
export function torque() { if (!T) T = make(); return T; }

function make() {
  const canvas = document.createElement('canvas'); canvas.className = 'tq-canvas';
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' }); } catch { return null; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x15110e); scene.fog = new THREE.Fog(0x15110e, 6, 11);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
  const room = buildRoom(scene), bot = buildBot(); scene.add(bot.root);
  bot.root.position.copy(room.pad);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  let view = 'room', host = null, raf = 0, last = 0, visible = true, item = null, itemKey = '';

  // ------------------------------------------------ behaviour
  const S = { mood: 'steady', charge: 0.6, night: false, exam: false, act: null, t0: 0, until: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), talkUntil: 0, nextBlink: 1, lookAt: new THREE.Vector2(), look: new THREE.Vector2(), sitting: 1, z: [] };
  const now = () => performance.now() / 1000;
  function start(act, dur, extra = {}) { Object.assign(S, { act, t0: now(), until: now() + dur }, extra); }
  function walkTo(p, then) { const d = bot.root.position.distanceTo(p); start('walk', Math.max(0.6, d / 0.55), { from: bot.root.position.clone(), to: p.clone(), then }); }
  function decide() {
    const r = Math.random();
    if (S.night) return S.sitting > 0.9 ? start('sleep', 6) : walkTo(room.pad, () => start('sit', 2));
    if (S.exam && r < 0.4) return start('pace', 5, { from: bot.root.position.clone() });
    if (S.mood === 'low') {
      if (bot.root.position.distanceTo(room.pad) > 0.1) return walkTo(room.pad, () => start('sit', 2));
      return start(r < 0.5 ? 'slump' : 'tap', 4 + Math.random() * 3);
    }
    if (S.mood === 'full') {
      if (r < 0.25) return start('dance', 3.2);
      if (r < 0.45) return start('hop', 0.9);
      if (r < 0.7) return walkTo(new THREE.Vector3(lerp(-0.6, 1.4, Math.random()), 0, lerp(-0.4, 0.9, Math.random())), () => start('idle', 2));
      return start('idle', 3 + Math.random() * 2);
    }
    if (r < 0.25) return walkTo(room.window, () => start('gaze', 4));
    if (r < 0.5) return walkTo(room.pad, () => start('sit', 5));
    if (r < 0.7) return walkTo(room.center, () => start('idle', 3));
    return start('idle', 3 + Math.random() * 3);
  }

  function pose(dt) {
    const t = now(), k = clamp((t - S.t0) / Math.max(0.01, S.until - S.t0)), slow = S.mood === 'low' ? 0.6 : S.mood === 'full' ? 1.25 : 1;
    let hipY = 0, roll = 0, pitch = 0, yaw = null, legA = 0, jaw = 0, lidTarget = 0.05, sit = 0, spin = 0, eyeGlow = S.mood === 'low' ? 0.55 : S.mood === 'full' ? 1.25 : 0.95;
    const breath = Math.sin(t * 2.2 * slow) * 0.008;
    switch (S.act) {
      case 'walk': {
        const p = new THREE.Vector3().lerpVectors(S.from, S.to, ease(k)); bot.root.position.copy(p);
        const dir = new THREE.Vector3().subVectors(S.to, S.from); if (dir.lengthSq() > 1e-4) yaw = Math.atan2(dir.x, dir.z);
        const ph = (t - S.t0) * 9 * slow; legA = Math.sin(ph) * 0.55; roll = Math.sin(ph) * 0.09; hipY = Math.abs(Math.cos(ph)) * 0.035;
        break;
      }
      case 'sit': case 'sleep': sit = 1; if (S.act === 'sleep') { lidTarget = 1; eyeGlow = 0.12; pitch = 0.12; } else lidTarget = 0.3; break;
      case 'slump': sit = 1; pitch = 0.22; lidTarget = 0.55; roll = Math.sin(t * 0.7) * 0.03; break;
      case 'tap': { pitch = -0.05; lidTarget = 0.45; legA = 0; S.tap = Math.max(0, Math.sin(t * 7)); break; }   // strict: foot taps, eye narrowed at you
      case 'gaze': yaw = Math.PI; pitch = -0.12; break;
      case 'hop': { const h = Math.sin(Math.PI * k); hipY = h * 0.32; legA = -h * 0.5; spin = ease(k) * Math.PI * 2; lidTarget = 0.4; jaw = h * 0.5; break; }
      case 'dance': { const ph = (t - S.t0) * 7; hipY = Math.abs(Math.sin(ph)) * 0.08; roll = Math.sin(ph) * 0.18; legA = Math.sin(ph) * 0.45; jaw = (Math.sin(ph * 2) > 0) * 0.5; spin = k > 0.7 ? ease((k - 0.7) / 0.3) * Math.PI * 2 : 0; lidTarget = 0.4; break; }
      case 'pace': { const ph = (t - S.t0) * 0.9, x = Math.sin(ph) * 0.7; bot.root.position.set(S.from.x + x, 0, S.from.z); yaw = Math.cos(ph) > 0 ? Math.PI / 2 : -Math.PI / 2; legA = Math.sin(t * 9) * 0.5; roll = Math.sin(t * 9) * 0.07; hipY = Math.abs(Math.cos(t * 9)) * 0.03; break; }
      case 'wake': { lidTarget = k < 0.4 ? 1 - k / 0.4 : 0.05; hipY = k > 0.5 ? Math.sin(Math.PI * (k - 0.5) / 0.5) * 0.2 : 0; jaw = k > 0.5 ? 0.45 : 0; yaw = 0; break; }
      case 'show': { spin = ease(k) * Math.PI * 2; hipY = Math.sin(Math.PI * k) * 0.12; lidTarget = 0.35; break; }
      default: break;
    }
    // talking: the jaw opens and closes on syllables, the head tilts while it speaks
    if (t < S.talkUntil) { jaw = Math.max(jaw, (Math.sin(t * 17) * 0.5 + 0.5) * (0.25 + 0.25 * Math.sin(t * 5.3))); roll += Math.sin(t * 1.7) * 0.06; pitch -= 0.05; }
    // facing: turn toward the camera when idle, smoothly
    const camYaw = Math.atan2(camera.position.x - bot.root.position.x, camera.position.z - bot.root.position.z);
    const targetYaw = yaw == null ? camYaw + S.look.x * 0.5 : yaw;
    let dy = targetYaw - bot.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    bot.root.rotation.y += dy * Math.min(1, dt * 5);
    // idle glances and blinking
    if (t > S.nextBlink) { S.blink = t; S.nextBlink = t + 2.5 + Math.random() * 4; if (Math.random() < 0.4) S.lookAt.set((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.3); }
    S.look.lerp(S.lookAt, Math.min(1, dt * 3));
    const blink = S.blink && t - S.blink < 0.16 ? 1 - Math.abs((t - S.blink) / 0.08 - 1) : 0;
    S.sitting = lerp(S.sitting, sit, Math.min(1, dt * 4));
    bot.hip.position.y = hipY + breath - S.sitting * 0.17;
    bot.legs.forEach((l, i) => { l.rotation.x = (i ? -legA : legA) - S.sitting * 1.2; l.position.z = S.sitting * 0.08; });
    if (S.act === 'tap') bot.legs[1].rotation.x = -(S.tap || 0) * 0.35;
    bot.body.rotation.set(pitch + S.look.y * 0.3, S.look.x * 0.25 + spin, roll);
    bot.jaw.rotation.x = jaw * 0.55;
    bot.lid.scale.y = lerp(bot.lid.scale.y, Math.max(lidTarget, blink), Math.min(1, dt * 14)); bot.lid.position.y = 0.56 - bot.lid.scale.y * 0.11;
    bot.M.eye.emissiveIntensity = lerp(bot.M.eye.emissiveIntensity, eyeGlow, Math.min(1, dt * 3)); bot.eyeLight.intensity = bot.M.eye.emissiveIntensity * 0.15;
    // charge shows on the antenna bulb and the three back cells
    const cc = S.charge >= 0.7 ? 0x55ff99 : S.charge >= 0.35 ? 0xffc23a : 0xff4a3a;
    bot.M.bulb.color.setHex(cc); bot.M.bulb.emissive.setHex(cc); bot.M.bulb.emissiveIntensity = S.charge < 0.35 ? 1 + Math.sin(t * 3) * 0.9 : 2;
    bot.cells.forEach((m, i) => { const on = S.charge > i / 3 + 0.05; m.material.emissive.setHex(on ? cc : 0x111111); m.material.color.setHex(on ? cc : 0x222222); });
    room.ringMat.emissiveIntensity = 1.2 + (S.sitting > 0.8 ? Math.sin(t * 2) * 0.8 : 0);
    if (t > S.until && S.act !== null) { const then = S.then; S.then = null; S.act = null; if (then) then(); }
    if (S.act === null) decide();
  }

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    if (!visible || !host || document.hidden) return;
    if (ms - last < 33) return;   // about 30 fps is plenty, and kinder to the battery
    const dt = Math.min(0.1, (ms - last) / 1000); last = ms;
    // framing fits the screen shape: narrow (portrait) hosts pull the camera back so the room or Torque stays in view
    const fit = Math.max(1, (view === 'mini' ? 0.95 : 1.25) / camera.aspect);
    const look = view === 'mini' ? new THREE.Vector3(bot.root.position.x, 0.48, bot.root.position.z) : new THREE.Vector3(0.45, 0.5, -0.25);
    const dir = view === 'mini' ? new THREE.Vector3(0.35, 0.22, 1).normalize() : new THREE.Vector3(0.22, 0.3, 1).normalize();
    const want = look.clone().addScaledVector(dir, (view === 'mini' ? 2.6 : 5.6) * fit);
    camera.position.lerp(want, Math.min(1, dt * 3)); S.camLook = (S.camLook || look.clone()).lerp(look, Math.min(1, dt * 3)); camera.lookAt(S.camLook);
    pose(dt);
    renderer.render(scene, camera);
  }
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); }) : null;
  function attach(el, which) {
    if (!el) { host = null; return; }
    if (canvas.parentNode !== el) el.appendChild(canvas);
    host = el; view = which || 'room';
    const r = el.getBoundingClientRect(); renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    camera.aspect = Math.max(1, r.width) / Math.max(1, r.height); camera.updateProjectionMatrix();
    if (io) { io.disconnect(); io.observe(el); }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  canvas.addEventListener('pointerdown', () => { start('hop', 0.9); S.talkUntil = now() + 1.4; });
  return {
    attach,
    set({ charge, night, exam, month, unlocked, phase }) {
      S.charge = clamp(charge ?? S.charge); S.mood = S.charge >= 0.7 ? 'full' : S.charge >= 0.35 ? 'steady' : 'low';
      if (night !== S.night) { S.night = night; S.act = null; }
      S.exam = !!exam;
      room.glass.material.map = glassTex(phase === 'night' || phase === 'dusk'); room.glass.material.needsUpdate = true;
      const key = unlocked ? month : '';
      if (key !== itemKey) { itemKey = key; if (item) bot.hat.remove(item); item = key ? itemOf(month).make(bot.M) : null; if (item) bot.hat.add(item); }
    },
    react(ev) {
      if (ev === 'open') start('wake', 1.6);
      if (ev === 'done') start('hop', 0.9);
      if (ev === 'item') start('show', 1.8);
      if (ev === 'talk') S.talkUntil = now() + 2.4;
    },
  };
}
