// A new hat arrives in Torque's workshop: a drone sets a parcel down beside him, he slits the tape, lifts the hat out,
// puts it on and pushes the box aside. This file builds the drone and the parcel and says, for any moment t of the scene
// (seconds), where everything is and what he does; torque.js plays it, once per hat.
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

const PI = Math.PI, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const ramp = (t, a, b) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const during = (t, a, b, soft = 0.2) => ramp(t, a, a + soft) * (1 - ramp(t, b - soft, b));   // 0 .. 1 .. 0
const std = (color, roughness = 0.8, metalness = 0, x = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...x });
const put = (g, geo, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (r, h, n = 20) => new THREE.CylinderGeometry(r, r, h, n);
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- when things happen
export const CUE = { hover: 2, release: 3.1, thud: 3.27, bow: 3.6, leave: 3.9, gone: 5.6, lean: 4.9, cut: 5.8, slit: 6.9, open: 7.1, reach: 7.7, lift: 8.2, show: 9.2, raise: 10, on: 11.2, push: 12.7, end: 13.8 };
const DROP = 0.14, CRUISE = 1.95;                      // the last bit it falls; the drone's height
const SPOT = new THREE.Vector3(-0.54, 0, 0.06), TURN = 0.8;   // where he stands for it, and how far he turns to it
export const ASIDE = new THREE.Vector3(1.04, 0, 0.3);   // where the empty box ends up, clear of where he rolls
const HAT = 0.25 * 1.1 * 1.55;                         // a hat's size on his head, in metres per hat unit (torque-body.js)

// ---------------------------------------------------------------- arms: the joint numbers that bring a hand to a place
// The same joints as in torque-body.js, in his upper body's own space. from: the numbers to start at.
const e1 = new THREE.Euler(0, 0, 0, 'ZXY'), e2 = new THREE.Euler(0, 0, 0, 'ZXY');
export function handAt(s, [x, z, e, i], out = new THREE.Vector3()) {
  return out.set(0, -0.145, 0).applyEuler(e2.set(e, 0, -s * i)).add(tmp.set(0, -0.106, 0)).applyEuler(e1.set(x, 0, s * z)).add(tmp.set(s * 0.012, 0, 0)).multiplyScalar(0.92).add(tmp.set(s * 0.114, 0.13, 0.004));
}
const tmp = new THREE.Vector3(), LIMIT = [[-2.7, 0.6], [-0.25, 2.6], [-2.2, -0.05], [-0.3, 1.1]];
export function reach(s, target, from) {
  const q = [...from], p = new THREE.Vector3(), r = new THREE.Vector3(), J = q.map(() => new THREE.Vector3()), M = new THREE.Matrix3();
  for (let n = 0; n < 10; n++) {
    handAt(s, q, p); r.subVectors(target, p);
    q.forEach((v, k) => { const d = [...q]; d[k] = v + 1e-3; handAt(s, d, J[k]).sub(p).multiplyScalar(1e3); });
    const m = (a, b) => J.reduce((t, j) => t + j[a] * j[b], 0) + (a === b ? 1e-3 : 0);
    M.set(m('x', 'x'), m('x', 'y'), m('x', 'z'), m('y', 'x'), m('y', 'y'), m('y', 'z'), m('z', 'x'), m('z', 'y'), m('z', 'z')).invert();
    r.applyMatrix3(M); q.forEach((v, k) => { q[k] = clamp(v + clamp(J[k].dot(r), -0.35, 0.35), ...LIMIT[k]); });
  }
  return q;
}

// ---------------------------------------------------------------- the drone
function buildDrone() {
  const g = new THREE.Group(), dark = std(0x24262b, 0.5, 0.2), orange = std(0xe2661f, 0.45), white = std(0xe9e5dc, 0.5), props = [];
  put(g, new RoundedBoxGeometry(0.26, 0.09, 0.2, 3, 0.035), white); put(g, new RoundedBoxGeometry(0.2, 0.03, 0.15, 3, 0.012), orange, 0, 0.05, 0);
  put(g, new THREE.SphereGeometry(0.034, 20, 14), dark, 0, -0.02, 0.1); put(g, new THREE.SphereGeometry(0.014, 14, 10), std(0x63dcff, 0.2, 0, { emissive: 0x63dcff, emissiveIntensity: 0.9 }), 0, -0.02, 0.128);
  const blur = new THREE.MeshBasicMaterial({ color: 0xd8dde4, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const arm = put(g, B(0.2, 0.018, 0.026), dark, x * 0.16, 0.01, z * 0.11); arm.rotation.y = -x * z * 0.5;
    put(g, C(0.02, 0.05), dark, x * 0.25, 0.025, z * 0.16);
    const p = new THREE.Group(); p.position.set(x * 0.25, 0.056, z * 0.16); g.add(p); props.push(p); p.userData.way = x * z;
    put(p, B(0.22, 0.004, 0.016), dark); const disc = put(p, new THREE.CircleGeometry(0.115, 28), blur, 0, 0.003, 0); disc.rotation.x = -PI / 2; disc.castShadow = disc.receiveShadow = false;
    put(g, new THREE.SphereGeometry(0.009, 10, 8), std(z > 0 ? 0xffb347 : 0xff4a3a, 0.4, 0, { emissive: z > 0 ? 0xffb347 : 0xff4a3a, emissiveIntensity: 1.6 }), x * 0.25, -0.006, z * 0.16);
  }
  for (const x of [-1, 1]) { put(g, B(0.012, 0.07, 0.012), dark, x * 0.09, -0.07, 0); put(g, B(0.014, 0.01, 0.18), dark, x * 0.09, -0.105, 0); }
  const cord = new THREE.Group(); g.add(cord); const line = put(cord, new THREE.CylinderGeometry(0.004, 0.004, 1, 6).translate(0, -0.5, 0), dark), hook = put(cord, new THREE.TorusGeometry(0.018, 0.005, 8, 16, 5), std(0xc2c7ce, 0.35, 0.7));
  return { g, props, cord, line, hook };
}

// ---------------------------------------------------------------- the parcel
function label() {
  const c = document.createElement('canvas'); c.width = 600; c.height = 340; const g = c.getContext('2d'), R = seeded(7);
  g.fillStyle = '#f3ede0'; g.fillRect(0, 0, 600, 340); g.fillStyle = '#1c1c1e'; g.font = '700 46px Arial'; g.fillText('TORQUE', 30, 64); g.font = '600 32px Arial'; g.fillText('THE WORKSHOP, STUDYHUB', 30, 116);
  for (let x = 30; x < 560;) { const b = 3 + Math.floor(R() * 9); g.fillRect(x, 240, b, 72); x += b + 3 + Math.floor(R() * 8); }
  g.translate(390, 186); g.rotate(-0.09); g.strokeStyle = g.fillStyle = '#2c7a4b'; g.lineWidth = 7; g.strokeRect(-195, -34, 390, 68); g.font = '800 42px Arial'; g.textAlign = 'center'; g.fillText('RIGHT ADDRESS', 0, 15);   // unlike his own box
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// w, h, d: its size. Four walls, four flaps on hinges, a strip of tape that parts from right to left.
function buildBox(w, h, d) {
  const g = new THREE.Group(), card = std(0xb98d5c, 0.95), inside = std(0x8f6a43, 1), tapeM = std(0xe8b04a, 0.35), T = 0.012, flaps = [];
  put(g, B(w, T, d), inside, 0, T / 2, 0);
  for (const s of [-1, 1]) { put(g, B(w, h, T), card, 0, h / 2, s * (d / 2 - T / 2)); put(g, B(T, h, d - 2 * T), card, s * (w / 2 - T / 2), h / 2, 0); }
  // the short pair lies under the long pair
  for (const s of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(s * w / 2, h - 0.002, 0); g.add(a); const L = Math.min(w / 2, 0.2); put(a, B(L, T * 0.7, d - 0.02).translate(-s * L / 2, 0, 0), card); flaps.push({ f: a, axis: 'z', way: -s, to: 2.2 });
    const b = new THREE.Group(); b.position.set(0, h + 0.008, s * d / 2); g.add(b); put(b, B(w, T * 0.7, d / 2 - 0.002).translate(0, 0, -s * d / 4), card); flaps.push({ f: b, axis: 'x', way: s, to: s > 0 ? 2.45 : 1.95 });
    const half = put(b, B(w, 0.003, 0.03).translate(0, 0.007, -s * (d / 2 - 0.016)), tapeM); half.castShadow = false;   // each half of the cut tape stays on its flap
  }
  const tape = put(g, B(w, 0.004, 0.066).translate(-w / 2, 0, 0), tapeM, w / 2, h + 0.0165, 0);
  for (const s of [-1, 1]) put(g, B(0.003, 0.1, 0.066), tapeM, s * (w / 2 + 0.001), h - 0.05, 0);
  const lw = Math.min(0.36, w * 0.72), tag = put(g, new THREE.PlaneGeometry(lw, lw * 340 / 600), std(0xffffff, 0.8, 0, { map: label() }), 0, h * 0.47, d / 2 + 0.002); tag.rotation.z = 0.02;
  return { g, flaps, tape, w, h, d };
}

export function buildParcel(scene) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const drone = buildDrone(); group.add(drone.g);
  const hold = new THREE.Group(); group.add(hold);   // carries the hat until it is on his head
  // packing paper: thrown up when the flaps spring open, then it lies around the box
  const N = 34, bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.03, 0.09), std(0xffffff, 0.95, 0, { side: THREE.DoubleSide }), N), R = seeded(21), o = new THREE.Object3D(), tone = new THREE.Color();
  const fly = Array.from({ length: N }, (_, i) => { bits.setColorAt(i, tone.set([0xf3ede0, 0xe0c9a0, 0xe8b04a, 0xf0752a][i % 7 === 0 ? 3 : i % 3])); const a = R() * 2 * PI, r = 0.25 + R() * 0.55; return { vx: Math.cos(a) * r, vz: Math.sin(a) * r, vy: 1.5 + R() * 1.4, spin: 3 + R() * 9, ph: R() * 6, t: R() * 0.12 }; });
  bits.castShadow = true; bits.frustumCulled = false; group.add(bits);
  let box = null, at = null, size = null;
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), q1 = new THREE.Quaternion(), s1 = new THREE.Vector3(), v = new THREE.Vector3(), arm = { '-1': [0.12, 0.1, -1.5, 0.75], 1: [0.12, 0.1, -1.5, 0.75] };
  function drop() { if (box) { box.g.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); } }); box.g.removeFromParent(); box = null; } hold.clear(); group.visible = false; }

  // hat: the model. over: it covers his whole head, so it travels smaller than it sits on him. size.over: how high it must pass to clear his hoods.
  function load(hat, over) {
    drop(); hat.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(hat), k = over ? 0.62 : 1; b.getSize(v).multiplyScalar(HAT * k);
    size = { k, over: over ? (0.3 - b.min.y) * HAT : 0.07, w: v.x, h: v.y, d: v.z, mid: b.getCenter(new THREE.Vector3()).multiplyScalar(HAT) };
    box = buildBox(Math.max(0.42, v.x + 0.07), Math.max(0.34, v.y + 0.06), Math.max(0.36, v.z + 0.07)); group.add(box.g); hold.add(hat);
    at = new THREE.Vector3(SPOT.x + 0.31 + box.w / 2, 0, SPOT.z + 0.1); group.visible = true;
  }

  // Everything at time t. bot: his body. anchor: the group on his head the hat ends up in.
  // Returns what he does: root (where he stands), look (a point), W (pose numbers), and extras torque.js adds to its own.
  function step(t, bot, anchor) {
    const { w, h, d } = box, out = { W: {}, lift: 0, spin: 0, sit: 0, nod: 0, lid: 0.03, wave: 0, fast: false };
    // ---- the drone and what hangs from it
    const D = drone.g, come = ramp(t, 0, CUE.hover), go = clamp((t - CUE.leave) / (CUE.gone - CUE.leave)), bow = during(t, CUE.bow, CUE.bow + 0.42, 0.18);
    D.visible = t < CUE.gone;
    D.position.set(lerp(2.7, at.x, come) - 2.9 * go * go, CRUISE + 0.25 * (1 - come) + 0.5 * go * go + Math.sin(t * 3.3) * 0.018 - bow * 0.07 + 0.09 * during(t, CUE.release, CUE.release + 0.5, 0.12), at.z - 0.1 * go);   // it bobs up when the weight is gone
    const bank = (a, b) => ramp(t, a, a + 0.35) * (1 - ramp(t, b - 0.35, b));
    D.rotation.set(bow * 0.35, 0, 0.24 * bank(0, CUE.hover * 0.55) - 0.2 * bank(CUE.hover * 0.55, CUE.hover + 0.15) + 0.32 * ramp(t, CUE.leave, CUE.leave + 0.5));
    drone.props.forEach((p) => { p.rotation.y = t * 41 * p.userData.way; });
    const fall = clamp((t - CUE.release) / (CUE.thud - CUE.release)), low = ramp(t, CUE.hover, CUE.release - 0.1), hung = t < CUE.release;
    const top = h + 0.012, y = hung ? lerp(CRUISE - 0.3 - top, DROP, low) : DROP * (1 - fall * fall), cord = hung ? D.position.y - y - top : Math.max(0.12, (CRUISE - DROP - top) * (1 - ramp(t, CUE.release, CUE.bow + 0.2)));
    const swing = (hung ? 1 : 0) * Math.sin(t * 4.2) * 0.07 * (1 - low * 0.8);
    drone.cord.rotation.z = swing - D.rotation.z; drone.cord.rotation.x = -D.rotation.x; drone.line.scale.y = cord; drone.hook.position.y = -cord;
    // ---- the box
    const side = ramp(t, CUE.push + 0.25, CUE.push + 0.95), hit = t - CUE.thud, squash = hit > 0 && hit < 0.5 ? Math.exp(-hit * 9) * Math.cos(hit * 26) * 0.1 : 0, buzz = during(t, CUE.cut + 0.2, CUE.slit, 0.1);
    box.g.position.set(hung ? D.position.x + Math.sin(swing) * cord : lerp(at.x, ASIDE.x, side), y + (hung ? cord * (1 - Math.cos(swing)) : 0), lerp(at.z, ASIDE.z, side));
    box.g.rotation.set(0, (hung ? Math.sin(t * 1.1) * 0.12 * (1 - low) : 0) - side * 0.35, (hung ? swing : 0) + buzz * Math.sin(t * 90) * 0.004);
    box.g.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    const cut = ramp(t, CUE.cut + 0.2, CUE.slit); box.tape.visible = cut < 0.99; box.tape.scale.x = Math.max(0.01, 1 - cut); box.tape.position.x = lerp(w / 2, -w / 2, 0) - w * cut;
    const spring = (a) => { const k = Math.max(0, t - a); return k ? 1 - Math.exp(-k * 7) * Math.cos(k * 13) : 0; };
    box.flaps.forEach((f, i) => { f.f.rotation[f.axis] = f.way * f.to * spring(CUE.open + (f.axis === 'z' ? 0.09 : 0) + (i > 1 ? 0.03 : 0)); });
    // ---- packing paper
    bits.visible = t > CUE.open; if (bits.visible) {
      fly.forEach((f, i) => {
        const k = Math.max(0, t - CUE.open - 0.05 - f.t), vy = f.vy, y0 = h * 0.8, g = 3.4, land = (vy + Math.sqrt(vy * vy + 2 * g * (y0 - 0.012))) / g, q = Math.min(k, land), e = (1 - Math.exp(-q * 1.6)) / 1.6 * 1.7;
        let x = at.x + f.vx * e, z = at.z + f.vz * e; const down = k >= land;
        if (down && Math.abs(x - at.x) < w / 2 + 0.05 && Math.abs(z - at.z) < d / 2 + 0.05) { o.scale.setScalar(0); } else o.scale.setScalar(k > 0 ? 1 : 0);   // back into the box
        o.position.set(x + (down ? 0 : Math.sin(k * 5 + f.ph) * 0.02), down ? 0.013 + i * 0.0002 : y0 + vy * q - g * q * q / 2, z);
        o.rotation.set(down ? -PI / 2 : f.ph + q * f.spin, down ? 0 : q * f.spin * 0.4, f.ph); o.updateMatrix(); bits.setMatrixAt(i, o.matrix);
      });
      bits.instanceMatrix.needsUpdate = true;
    }
    // ---- the hat: in the box, up to his chest, over his head, on
    const M = size.mid, over = ramp(t, CUE.raise, CUE.on), worn = t >= CUE.on;
    hold.visible = !worn && t > CUE.open - 0.05;   // nothing shows through the closed lid
    const busy = ramp(t, CUE.lean, CUE.cut) * (1 - ramp(t, CUE.raise + 0.2, CUE.on)), turn = out.turn = TURN * busy;   // toward the box
    const root = out.root = new THREE.Vector3(SPOT.x + 0.1 * busy, 0, SPOT.z), far = 0.3 + size.d * 0.45, chestX = root.x + Math.sin(TURN) * far, chestZ = root.z + Math.cos(TURN) * far, chestY = 0.72 + size.h * 0.55, clearY = ramp(t, CUE.lift, CUE.lift + 0.75), out2 = ramp(t, CUE.lift + 0.5, CUE.show + 0.1);   // straight up out of the box, then across to him
    p0.set(lerp(at.x, chestX, out2), lerp(lerp(0.03 + size.h / 2, h + size.h / 2 + 0.05, clearY), chestY, out2), lerp(at.z, chestZ, out2));   // the middle of the hat
    if (!worn) {
      anchor.updateWorldMatrix(true, false); anchor.matrixWorld.decompose(p1, q1, s1);
      const k = lerp(size.k, 1, ramp(t, CUE.raise, CUE.raise + 0.7)), rise = ramp(t, CUE.raise, CUE.raise + 0.62), back = ramp(t, CUE.raise + 0.3, CUE.raise + 0.95), set = ramp(t, CUE.on - 0.28, CUE.on), clear = p1.y + size.over;
      hold.scale.setScalar(HAT * k); hold.quaternion.setFromEuler(new THREE.Euler(0, out2 * TURN * 0.8 + during(t, CUE.show, CUE.raise, 0.3) * Math.sin((t - CUE.show) * 7) * 0.22, 0)).slerp(q1, back);
      v.copy(M).multiplyScalar(k).applyQuaternion(hold.quaternion);
      hold.position.set(lerp(p0.x - v.x, p1.x, back), lerp(lerp(p0.y - v.y, clear, rise), p1.y, set), lerp(p0.z - v.z, p1.z, back));
    }
    // ---- him
    const near = v.copy(box.g.position).setY(h), high = D.position;
    out.look = t < CUE.thud ? (t < CUE.hover ? high.clone() : box.g.position.clone().setY(y + h / 2)) : t < CUE.leave + 0.9 ? high.clone() : t < CUE.lift ? near.clone() : t < CUE.on ? hold.position.clone().add(tmp.copy(M).multiplyScalar(0.7)) : t < CUE.push ? null : near.clone();
    const jump = t - CUE.thud; if (jump > 0 && jump < 0.36) { out.lift = Math.sin(jump / 0.36 * PI) * 0.09; out.lid = 0; }   // the thud makes him jump
    out.sit = 0.55 * during(t, CUE.lean, CUE.open + 0.05, 0.4) + 0.5 * during(t, CUE.reach, CUE.show - 0.2, 0.4);
    out.nod = 0.2 * during(t, CUE.lean, CUE.open + 0.1, 0.35) - 0.16 * during(t, CUE.open, CUE.reach, 0.12) + 0.2 * during(t, CUE.reach, CUE.show - 0.3, 0.3);
    const W = out.W;
    if (t > CUE.lean && t < CUE.cut + 0.1) { W.loupe = 1; W.ring = 1.1; }
    if (t > CUE.open - 0.05 && t < CUE.reach + 0.5) { W.ring = 0.9; W.tilt = 0.06; out.lid = 0; }
    if (t > CUE.show - 0.3 && t < CUE.raise + 0.2) { W.smile = 0.45; W.hz = 0.05 + Math.sin((t - CUE.show) * 3.4) * 0.13; W.ring = 0.7; }   // he likes it
    if (t > CUE.on - 0.22 && t < CUE.on + 0.22) out.lid = 1;                                            // eyes shut as it goes on
    const tap = t - CUE.on; if (tap > 0 && tap < 0.7) W.lift = -0.03 * Math.exp(-tap * 6) * Math.cos(tap * 20);   // it settles
    if (t > CUE.on + 0.2 && t < CUE.push) { W.smile = 0.5; W.ring = 0.8; out.lid = 0; }
    { const k = clamp((t - CUE.on - 0.35) / 1.05); out.spin = k * k * (3 - 2 * k) * 2 * PI; out.spun = k === 1; out.lift += Math.sin(k * PI) * 0.07; }   // and he shows it off
    // hands: a wave to the drone; then one holds the box while the other runs the driver along the tape; then both on the hat
    out.wave = during(t, CUE.leave, CUE.leave + 1, 0.2);
    const hand = (s, x, y0, z) => { const q = arm[s] = reach(s, bot.upper.worldToLocal(tmp2.set(x, y0, z)), arm[s]), n = s < 0 ? 'l' : 'r'; W[n + 'x'] = q[0]; W[n + 'z'] = q[1]; W[n + 'e'] = q[2]; W[n + 'i'] = q[3]; out.fast = true; };
    if (t > CUE.cut - 0.25 && t < CUE.open) { hand(-1, at.x - w / 2 + 0.06, h + 0.02, at.z + d * 0.36); hand(1, lerp(at.x + w * 0.3, at.x - w * 0.42, cut), h + 0.1, at.z); out.driver = true; }
    else if (t >= CUE.open && t < CUE.reach) { W.lx = W.rx = -0.3; W.lz = W.rz = 1.15; W.le = W.re = -0.7; W.li = W.ri = 0; }   // hands up, out of the way of the flaps
    else if (t >= CUE.reach && t < CUE.on + 0.12) {
      const c = v.copy(M).multiplyScalar(hold.scale.x).applyQuaternion(hold.quaternion).add(hold.position), half = size.w / size.k * hold.scale.x / HAT / 2;
      for (const s of [-1, 1]) hand(s, c.x + s * half * 0.96 * Math.cos(turn), c.y - size.h * 0.12 - over * 0.1, c.z - s * half * 0.96 * Math.sin(turn) + 0.08 * over);
    } else if (t > CUE.on + 0.3 && t < CUE.push - 0.3) { W.lx = W.rx = 0.05; W.lz = W.rz = 1.7; W.le = W.re = -0.35; W.li = W.ri = 0; }
    else if (t > CUE.push && t < CUE.push + 1) { W.rx = -0.5; W.rz = lerp(0.2, 1.3, ramp(t, CUE.push + 0.2, CUE.push + 0.6)); W.re = -0.25; W.ri = 0; }   // a push, and the box slides off
    out.worn = worn; out.done = t >= CUE.end;
    return out;
  }
  const tmp2 = new THREE.Vector3(), bounds = new THREE.Box3();
  return { group, load, step, clear: drop, get there() { return !!box; }, under: (ray) => !!box && ray.intersectsBox(bounds.setFromObject(box.g)) };
}
