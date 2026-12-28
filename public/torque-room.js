// Torque's workshop, his room on Progress: a wooden room with a bench, the box he was shipped in and the laptop he was
// meant to inspect, filling up with what Vlad has done (torque-traces.js counts it). Everything of one finish is merged into
// one mesh, so the full room costs a phone about as much as he does.

import * as THREE from './vendor/three.module.min.js';

const BACK = -1.05;   // the back wall
const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const grp = (x, y, z, parent) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const add = (g, geo, m, x = 0, y = 0, z = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.z = rz; g.add(o); return o; };
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (a, b, h, n = 24) => new THREE.CylinderGeometry(a, b, h, n);
const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const tag = (o, kind, x) => { o.userData.pick = { kind, x }; return o; };   // tapped, he says what it is

function planks(color, n) {
  const R = seeded(9), t = paint(512, 512, (g, W, H) => {
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const x = i * W / n; g.fillStyle = `rgba(${R() > 0.5 ? '255,220,180' : '0,0,0'},${R() * 0.1})`; g.fillRect(x, 0, W / n, H); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 0, 2, H);
      for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(0,0,0,${R() * 0.1})`; g.fillRect(x + R() * W / n, R() * H, 1, 60 + R() * 300); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// Merge every plain-coloured mesh of a group into one mesh per finish, its colours carried by the vertices.
function merge(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), v = new THREE.Vector3(), sets = new Map();
  root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial && !o.material.map) { const m = o.material, k = [m.roughness, m.metalness, m.side, m.emissive.getHex() ? m.uuid : ''].join('|'); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(o); } });
  for (const list of sets.values()) {
    const P = [], Q = [], K = [], m0 = list[0].material;
    for (const o of list) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position, n = g.attributes.normal, c = o.material.color;
      M.multiplyMatrices(inv, o.matrixWorld); N.getNormalMatrix(M);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); Q.push(v.x, v.y, v.z); K.push(c.r, c.g, c.b); }
      o.parent.remove(o); if (g !== o.geometry) g.dispose(); o.geometry.dispose();
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
    const mat = m0.clone(); mat.color.set(0xffffff); mat.vertexColors = true; root.add(new THREE.Mesh(geo, mat));
    for (const o of list) o.material.dispose();
  }
  root.traverse((o) => { if (o.isMesh && !o.userData.flat) { o.castShadow = true; o.receiveShadow = true; } });
}
// where each tagged thing is, taken before the merge
function boxes(root, out) { root.updateMatrixWorld(true); root.traverse((o) => { if (o.userData.pick) out.push({ ...o.userData.pick, box: new THREE.Box3().setFromObject(o).expandByScalar(0.025) }); }); return out; }
function clear(root) { root.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); o.material.dispose(); }); root.clear(); }

// ITEMS: the monthly hats, from torque.js. onChange: called when a photo has loaded.
export function buildWorkshop(scene, ITEMS, onChange) {
  const group = new THREE.Group(), fixed = grp(0, 0, 0, group), kept = grp(0, 0, 0, group); scene.add(group);
  const oak = () => std(0x4c3c30, 0.7), dark = () => std(0x3b2c22, 0.6), steel = () => std(0xc2c7ce, 0.35, 0.7), orange = () => std(0xf0752a, 0.5), paper = () => std(0xeee6d6, 0.9);

  // ---- the shell: charcoal-stained wood, close to the app's own panels, so his things carry the colour and not the walls
  const wall = planks('#4a443f', 12); wall.repeat.set(3, 1); add(fixed, new THREE.PlaneGeometry(10.5, 4.6), std(0xffffff, 0.92, 0, { map: wall }), 0, 2.1, BACK);
  const boards = planks('#4d463f', 9); boards.repeat.set(3, 1.4); add(fixed, new THREE.PlaneGeometry(10.5, 5), std(0xffffff, 0.75, 0, { map: boards }), 0, 0, 1.4).rotation.x = -Math.PI / 2;
  add(fixed, B(10.5, 0.1, 0.03), std(0x26221e), 0, 0.05, BACK + 0.015);
  const rug = add(fixed, new THREE.CircleGeometry(0.62, 48), std(0x4a2a22, 1), -0.02, 0.006, 0.15); rug.rotation.x = -Math.PI / 2;
  const ring = add(fixed, new THREE.RingGeometry(0.5, 0.54, 48), std(0x8f7a5a, 1), -0.02, 0.009, 0.15); ring.rotation.x = -Math.PI / 2;

  // ---- the window, with the real weather in it
  const win = tag(grp(-1, 1.52, BACK + 0.03, fixed), 'window'), pane = document.createElement('canvas'); pane.width = 256; pane.height = 212;
  const weather = new THREE.CanvasTexture(pane); weather.colorSpace = THREE.SRGBColorSpace;
  add(win, B(1.02, 0.86, 0.06), dark()); add(win, new THREE.PlaneGeometry(0.9, 0.74), new THREE.MeshBasicMaterial({ map: weather, toneMapped: false }), 0, 0, 0.035).userData.flat = true;
  add(win, B(0.03, 0.74, 0.03), dark(), 0, 0, 0.045); add(win, B(0.9, 0.03, 0.03), dark(), 0, 0.02, 0.045); add(win, B(1.12, 0.05, 0.16), dark(), 0, -0.45, 0.06);

  // ---- shelf, bench, pegboard, tools, lamp
  const shelfAt = [-1, 0.64, BACK + 0.15], shelf = grp(...shelfAt, fixed); add(shelf, B(1.02, 0.04, 0.26), oak()); for (const x of [-0.45, 0.45]) add(shelf, B(0.03, 0.14, 0.2), std(0x2a2a2e, 0.5, 0.6), x, -0.09, -0.02);
  const benchAt = [0.98, 0, BACK + 0.33], bench = grp(...benchAt, fixed); add(bench, B(1.5, 0.07, 0.58), std(0x6a5240, 0.6), 0, 0.66, 0); add(bench, B(1.3, 0.04, 0.46), oak(), 0, 0.2, 0);
  for (const x of [-0.66, 0.66]) for (const z of [-0.22, 0.22]) add(bench, B(0.07, 0.63, 0.07), std(0x3a2b20), x, 0.315, z);
  const pegAt = [1, 1.42, BACK + 0.03], peg = grp(...pegAt, fixed);
  add(peg, B(1.36, 0.86, 0.03), std(0xffffff, 0.9, 0, { map: paint(512, 320, (g, W, H) => { g.fillStyle = '#6f6355'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(50,30,15,.55)'; for (let x = 16; x < W; x += 22) for (let y = 16; y < H; y += 22) { g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); } }) }));
  const tool = (x, y) => { const g = grp(x, y, 0.035, peg); g.scale.setScalar(1.15); return g; };
  { const g = tool(0.55, 0.18); add(g, B(0.026, 0.22, 0.014), steel()); add(g, new THREE.TorusGeometry(0.03, 0.012, 8, 20, 4.6), steel(), 0, 0.13, 0, 2.5); add(g, new THREE.TorusGeometry(0.022, 0.01, 8, 20), steel(), 0, -0.12); }
  { const g = tool(0.43, 0.17); add(g, C(0.016, 0.02, 0.12), orange(), 0, -0.05); add(g, C(0.006, 0.006, 0.13), steel(), 0, 0.07); }
  { const g = tool(0.31, 0.18); add(g, C(0.011, 0.013, 0.2), std(0x7a4a2a), 0, -0.04); add(g, B(0.11, 0.045, 0.04), steel(), 0, 0.08); }
  const lamp = grp(0.72, 2.13, -0.45, fixed); add(lamp, C(0.006, 0.006, 1.4, 8), std(0x111111), 0, 0.75); add(lamp, new THREE.CylinderGeometry(0.05, 0.19, 0.16, 36, 1, true), std(0x2f4a44, 0.4, 0.3, { side: THREE.DoubleSide }));
  const bulb = add(lamp, new THREE.SphereGeometry(0.05, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }), 0, -0.05); bulb.userData.flat = true;
  const mug = grp(0.42, 0.7, -0.55, fixed); add(mug, C(0.045, 0.042, 0.1), std(0xece4d6, 0.4), 0, 0.05); add(mug, new THREE.TorusGeometry(0.028, 0.008, 8, 18), std(0xece4d6, 0.4), 0.05, 0.05);
  { // a tray of screws and standoffs, sorted
    const g = grp(0.86, 0.7, -0.52, fixed); g.rotation.y = 0.1; add(g, B(0.3, 0.022, 0.16), std(0x26333f, 0.6), 0, 0.011); for (const x of [-0.074, 0, 0.074]) add(g, B(0.005, 0.02, 0.15), std(0x3a4b5b, 0.6), x, 0.028);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) add(g, i % 2 ? C(0.008, 0.008, 0.012, 6) : C(0.005, 0.005, 0.022, 8), i % 2 ? std(0xc9973f, 0.35, 0.7) : steel(), -0.115 + i * 0.076 + (j % 2) * 0.018, 0.03, -0.05 + j * 0.025);
  }

  let screen = null;
  // ---- the box he arrived in by mistake, and the laptop he was meant to inspect
  {
    const g = tag(grp(-1.12, 0, -0.42, fixed), 'box'), card = () => std(0x86694b, 0.95); g.rotation.y = 0.28;
    for (const [w, d, x, z] of [[0.52, 0.02, 0, 0.2], [0.52, 0.02, 0, -0.2], [0.02, 0.4, 0.25, 0], [0.02, 0.4, -0.25, 0]]) add(g, B(w, 0.4, d), card(), x, 0.2, z);
    add(g, B(0.52, 0.012, 0.2), card(), 0, 0.375, 0.29).rotation.x = 0.75; add(g, B(0.2, 0.012, 0.4), card(), -0.34, 0.37, 0, 0.6); add(g, B(0.46, 0.1, 0.36), std(0x33363b, 1), 0, 0.3);
    add(g, new THREE.PlaneGeometry(0.3, 0.17), std(0xffffff, 0.8, 0, { map: paint(600, 340, (c, W, H) => {
      c.fillStyle = '#efe9dc'; c.fillRect(0, 0, W, H); c.fillStyle = '#1c1c1e'; c.font = '700 40px Arial'; c.fillText('T-01 INSPECTION UNIT', 30, 62); c.font = '600 32px Arial'; c.fillText('TO: LAPTOP LINE, FINAL CHECK', 30, 118);
      const R = seeded(3); for (let x = 30; x < 560;) { const b = 3 + Math.floor(R() * 9); c.fillRect(x, 235, b, 75); x += b + 3 + Math.floor(R() * 8); }
      c.translate(330, 186); c.rotate(-0.1); c.strokeStyle = c.fillStyle = '#c23a28'; c.lineWidth = 7; c.strokeRect(-210, -36, 420, 72); c.font = '800 46px Arial'; c.textAlign = 'center'; c.fillText('WRONG ADDRESS', 0, 17);
    }) }), 0.03, 0.17, 0.212);
  }
  {
    const g = tag(grp(1.2, 0.7, -0.66, fixed), 'laptop'), al = () => std(0xb9bec5, 0.4, 0.5); g.rotation.y = -0.3;
    add(g, B(0.36, 0.014, 0.24), al(), 0, 0.007); add(g, B(0.31, 0.002, 0.1), std(0x1d1f23), 0, 0.015, -0.03); add(g, B(0.1, 0.002, 0.06), std(0x9fa4ab, 0.5, 0.4), 0, 0.015, 0.07);
    const lid = grp(0, 0.012, -0.12, g); lid.rotation.x = -0.28; add(lid, B(0.36, 0.23, 0.01), al(), 0, 0.115);
    screen = add(lid, new THREE.PlaneGeometry(0.335, 0.205), new THREE.MeshBasicMaterial({ map: paint(480, 300, (c, W, H) => { const k = c.createLinearGradient(0, 0, 0, H); k.addColorStop(0, '#2d4668'); k.addColorStop(1, '#0f1722'); c.fillStyle = k; c.fillRect(0, 0, W, H); c.fillStyle = '#e8b04a'; c.fillRect(40, 190, 120, 34); c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(40, 60, 230, 26); c.fillStyle = 'rgba(255,255,255,.4)'; c.fillRect(40, 104, 160, 14); }) }), 0, 0.115, 0.0056); screen.userData.flat = true;
  }
  const fixedPicks = boxes(fixed, []); let picks = fixedPicks; merge(fixed);

  // ---- light: the lamp over the bench and what comes through the window. The room itself never moves, so the lamp's
  // shadows are drawn once (stale) and kept; torque.js lights him and draws his own shadow.
  const lampLight = new THREE.SpotLight(0xffd9ae, 17, 7, 1.15, 0.7, 1.5); lampLight.position.set(0.72, 2.1, -0.4); lampLight.target.position.set(0.7, 0, -0.3);
  lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.radius = 6; lampLight.shadow.bias = -0.0006; lampLight.shadow.normalBias = 0.01; lampLight.shadow.autoUpdate = false;
  const daylight = new THREE.PointLight(0xbfd8ff, 1.6, 3, 1.6); daylight.position.set(-1, 1.5, -0.6); group.add(lampLight, lampLight.target, daylight);

  // ---- what the term leaves behind
  function binderRow(list, room, parent, kind) {
    const raw = list.map((b) => 0.04 + Math.min(0.1, b.h * 0.0025)), fit = Math.min(1, room / (raw.reduce((a, b) => a + b + 0.008, 0) || 1)), R = seeded(5); let x = 0;
    list.forEach((b, i) => {
      const w = raw[i] * fit, h = 0.27 + R() * 0.03, g = tag(grp(x + w / 2, h / 2, 0, parent), kind, b); add(g, B(w, h, 0.2), std(b.color, 0.75));
      add(g, new THREE.PlaneGeometry(w * 0.98, h * 0.98), std(0xffffff, 0.75, 0, { map: paint(96, 300, (c, W, H) => { c.fillStyle = b.color; c.fillRect(0, 0, W, H); c.fillStyle = '#f3ecdf'; c.fillRect(12, 24, W - 24, 200); c.translate(W / 2, 124); c.rotate(-Math.PI / 2); c.scale(1, Math.min(1.6, 0.1 / w)); c.fillStyle = '#2a211a'; c.font = '700 34px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b.code, 0, 0, 190); }) }), 0, 0, 0.101);
      if (i && i === list.length - 1 && w < 0.09) { g.rotation.z = 0.14; g.position.x += 0.022; }   // the last one leans on the rest
      x += w + 0.008;
    });
  }
  let shown = '';
  function fill(t) {
    const k = JSON.stringify(t); if (k === shown) return false; shown = k;
    clear(kept); const R = seeded(11);
    binderRow(t.binders, 0.78, grp(shelfAt[0] - 0.47, shelfAt[1] + 0.02, shelfAt[2], kept), 'binder');
    binderRow(t.old, 0.95, grp(benchAt[0] - 0.55, 0.22, benchAt[2], kept), 'old');
    if (t.cup) { const g = tag(grp(shelfAt[0] + 0.41, shelfAt[1] + 0.02, shelfAt[2], kept), 'cup'), gold = () => std(0xf2b63c, 0.35, 0.45); add(g, C(0.055, 0.03, 0.08), gold(), 0, 0.12); add(g, C(0.01, 0.01, 0.05), gold(), 0, 0.06); add(g, C(0.04, 0.045, 0.025), gold(), 0, 0.0125); for (const s of [-1, 1]) add(g, new THREE.TorusGeometry(0.022, 0.006, 8, 16), gold(), s * 0.055, 0.125); }
    if (t.sheets) { const g = tag(grp(0.5, 0.7, -0.8, kept), 'sheets'), n = Math.min(44, t.sheets); for (let i = 0; i < n; i++) add(g, B(0.24, 0.006, 0.3), i % 5 ? paper() : std(0xd9cdb6), (R() - 0.5) * 0.02, 0.004 + i * 0.0068, (R() - 0.5) * 0.02).rotation.y = 0.2 + (R() - 0.5) * 0.16; }
    if (t.rocket) { const g = tag(grp(1.56, 0.665, -0.72, kept), 'rocket'); add(g, C(0.03, 0.03, 0.2), paper(), 0, 0.15); add(g, new THREE.ConeGeometry(0.03, 0.08, 24), orange(), 0, 0.29); for (const a of [0, 2.09, 4.18]) add(g, B(0.045, 0.07, 0.006), orange(), Math.cos(a) * 0.042, 0.075, Math.sin(a) * 0.042).rotation.y = -a; }
    if (t.tire) { const g = tag(grp(-0.12, 1.86, BACK + 0.09, kept), 'tire'); add(g, new THREE.TorusGeometry(0.2, 0.062, 16, 48), std(0x232226, 0.92)); add(g, C(0.012, 0.012, 0.08, 10), steel(), 0, 0.16, -0.03).rotation.x = Math.PI / 2; }
    const board = grp(...pegAt, kept);
    t.photos.forEach((p, i) => {   // the clips he watched Vlad win, newest first
      const g = tag(grp([-0.5, -0.27, -0.05, -0.52, -0.29, -0.06][i], [0.21, 0.24, 0.2, -0.14, -0.12, -0.15][i], 0.022, board), 'photo', p); g.rotation.z = [0.06, -0.05, 0.04, -0.05, 0.05, -0.03][i];
      add(g, B(0.2, 0.24, 0.004), paper()); add(g, new THREE.SphereGeometry(0.011, 10, 8), std(0xb8402c, 0.5), 0, 0.112, 0.006);
      const pic = paint(192, 192, (c) => { c.fillStyle = '#3a332c'; c.fillRect(0, 0, 192, 192); }); add(g, new THREE.PlaneGeometry(0.17, 0.17), std(0xffffff, 0.5, 0, { map: pic }), 0, 0.018, 0.004);
      const im = new Image(); im.onload = () => { if (shown !== k) return; const q = Math.min(im.width, im.height); pic.image.getContext('2d').drawImage(im, (im.width - q) / 2, (im.height - q) / 2, q, q, 0, 0, 192, 192); pic.needsUpdate = true; onChange(); }; im.src = `/media/${p.id}.jpg`;
    });
    t.hats.filter((m) => ITEMS[m]).forEach((m, i) => {
      if (m === t.worn) return;   // on his head
      const g = tag(grp([0.16, 0.37, 0.57][i], [-0.2, -0.2, -0.22][i], 0.09, board), 'hat', { name: ITEMS[m].name, month: new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-CA', { month: 'long', timeZone: 'UTC' }) }), hat = ITEMS[m].make(), h = ITEMS[m].hang || {}; hat.scale.setScalar(h.size || 0.28); hat.rotation.set(0.35, h.turn || 0, 0); hat.position.y = h.up || 0; g.add(hat);
    });
    if (t.pennants) {   // one a perfect day, a string of 18 at a time, up toward the ceiling
      const g = tag(grp(0, 0, BACK + 0.05, kept), 'pennants'), n = Math.min(54, t.pennants), sag = (u) => Math.sin(u * Math.PI * 2 % Math.PI) * 0.1;
      for (let row = 0; row * 18 < n; row++) {
        const y0 = 2.3 + row * 0.17, at = (u) => [-1.75 + u * 3.6, y0 - sag(u)];
        for (let s = 0; s < 24; s++) { const [x1, y1] = at(s / 24), [x2, y2] = at((s + 1) / 24 - 1e-4); add(g, B(Math.hypot(x2 - x1, y2 - y1), 0.006, 0.004), std(0x2b2019, 0.8), (x1 + x2) / 2, (y1 + y2) / 2, 0, Math.atan2(y2 - y1, x2 - x1)); }
        for (let i = 0; i < Math.min(18, n - row * 18); i++) { const [x, y] = at(i / 17.001), tri = new THREE.Shape(); tri.moveTo(-0.055, 0); tri.lineTo(0.055, 0); tri.lineTo(0, -0.14); add(g, new THREE.ShapeGeometry(tri), std([0xe8b04a, 0xf0752a, 0xece4d6][(i + row) % 3], 0.8, 0, { side: THREE.DoubleSide }), x, y, 0.004); }
      }
    }
    picks = [...fixedPicks, ...boxes(kept, [])]; merge(kept); lampLight.shadow.needsUpdate = true;
    return true;
  }

  const hit = new THREE.Vector3();
  return {
    group, pane, weather, fill, hasTire: () => !!JSON.parse(shown || '{}').tire,
    get stale() { return lampLight.shadow.needsUpdate; },
    // on: 0..1, how bright the lamp is; night: the window gives moonlight, which carries the room once the lamp is off
    dim(on, night) { lampLight.intensity = 17 * on; bulb.material.color.setRGB(1, 0.76, 0.45).multiplyScalar(0.04 + 0.96 * on); screen.material.color.setScalar(0.12 + 0.88 * on); daylight.intensity = night ? 1.6 + 2.2 * (1 - on) : 1.6; daylight.color.setHex(night ? 0x8b9cc4 : 0xbfd8ff); },
    // the thing under a ray, nearest first
    pick(ray) { let best = null, d = Infinity; for (const p of picks) if (ray.intersectBox(p.box, hit)) { const q = hit.distanceTo(ray.origin); if (q < d) { d = q; best = { ...p, at: p.box.getCenter(new THREE.Vector3()) }; } } return best; },
  };
}
