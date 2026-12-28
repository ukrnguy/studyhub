// Ascent scene pack "rocket" (MATH 100): sky palette, drawn scenery and the vehicle.
// game.js is the engine; this file is the look. Costly art (vehicle, pad, clouds, Moon, Mars,
// Milky Way, Earth texture) is pre-rendered once per size, so a frame is mostly drawImage calls.
import { MILESTONES, LEG, worldAt, worldIndex } from './core.js';
import { build } from './deepsky.js';
import { drawVehicle, loadRocket, useFont, VW } from './vehicle.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function prng(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mk(w, h, dpr = 1) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * dpr)); c.height = Math.max(1, Math.ceil(h * dpr));
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  return { c, x, w, h };
}
// rows: [q, ...values]; values at index in logIdx interpolate on a log scale.
function keyed(rows, q, logIdx = []) {
  if (q <= rows[0][0]) return rows[0].slice(1);
  for (let i = 1; i < rows.length; i++) if (q <= rows[i][0]) {
    const a = rows[i - 1], b = rows[i], t = ss(0, 1, (q - a[0]) / (b[0] - a[0]));
    return a.slice(1).map((v, j) => logIdx.includes(j)
      ? Math.exp(lerp(Math.log(v), Math.log(b[j + 1]), t)) : lerp(v, b[j + 1], t));
  }
  return rows[rows.length - 1].slice(1);
}
function blob(x, px, py, rx, ry, stops, rot = 0) { // soft elliptical radial gradient
  x.save(); x.translate(px, py); if (rot) x.rotate(rot); x.scale(1, ry / rx);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, rx);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, TAU); x.fill(); x.restore();
}

// ---------- sky ----------
const SKY = [ // dawn on the pad, into black
  [0,   24, 56, 112, 236, 170, 124],
  [.04, 16, 42, 96, 160, 158, 170],
  [.09, 8, 24, 62, 62, 98, 152],
  [.16, 3, 8, 24, 14, 30, 66],
  [.26, 1, 3, 10, 3, 7, 18],
  [1,   1, 2, 7, 2, 4, 11],
];
export function sky(p) {
  const v = keyed(SKY, cl(p, 0, 1)).map(Math.round);
  return [v.slice(0, 3), v.slice(3)];
}

const cache = new Map();
function memo(key, build) {
  if (!cache.has(key)) { if (cache.size > 24) cache.clear(); cache.set(key, build()); }
  return cache.get(key);
}

// ---------- planet pictures: rendered from public NASA and USGS maps by tools/ascent-planets.py ----------
// Until one has loaded (or if it never does), the drawn version below stands in.
const LIMB = { w: 1.24, h: .7 }; // the sharp patch covers this much of the globe's top, in globe radii
const pics = {};
export function loadPictures() {
  for (const k of ['moon', 'mars', 'earth', 'earth-limb', 'jupiter', 'saturn', 'neptune']) {
    if (pics[k]) continue;
    const im = pics[k] = new Image(); im.decoding = 'async';
    im.onerror = () => { delete pics[k]; }; // tried again at the next launch
    im.src = `/media/ascent/${k}.webp`;
  }
}
const pic = k => { const im = pics[k]; return im && im.complete && im.naturalWidth ? im : null; };

// ---------- sprites: clouds, Moon, Mars, Earth texture, Milky Way, pad ----------
function buildCloud(kind, dpr) {
  const r = prng(100 + kind);
  if (kind >= 2) { // thin dawn streak: long flat wisps, warm lit edge over a cool underside
    const W = 440, H = 80, { c, x } = mk(W, H, dpr);
    for (let i = 0; i < 46; i++) {
      const u = r(), px = W * (.06 + u * .88), py = H * .5 + Math.sin(u * 6 + kind) * 7 + (r() - .5) * 10;
      const rx = (24 + r() * 70) * (1 - Math.abs(u - .5)), ry = 2.5 + r() * 6;
      blob(x, px + 2, py + 3, rx, ry, [[0, 'rgba(96,104,140,.4)'], [1, 'rgba(96,104,140,0)']], (r() - .5) * .06);
      blob(x, px - 2, py - 1.5, rx * .9, ry * .7, [[0, 'rgba(255,226,206,.55)'], [.6, 'rgba(255,214,190,.3)'], [1, 'rgba(255,214,190,0)']], (r() - .5) * .06);
    }
    return { c, w: W, h: H };
  }
  const W = 300, H = 140, { c, x } = mk(W, H, dpr), base = H * .8, puffs = [];
  const env = u => Math.pow(Math.max(0, 1 - u * u), .65) * (.7 + .3 * Math.sin(u * 5 + kind * 2) ** 2);
  for (let i = 0; i < 22; i++) { const u = (r() * 2 - 1) * .8, e = env(u); puffs.push([W / 2 + u * W * .42, base - e * H * .42 * r(), 14 + e * 18 * r() + 6]); }
  for (let i = 0; i < 60; i++) { const u = r() * 2 - 1, e = env(u); puffs.push([W / 2 + u * W * .44, base - e * H * .55 + r() * 8, 4 + r() * 8 * (e + .3)]); }
  for (const [px, py, rr] of puffs) blob(x, px + 2, Math.min(base, py + 5), rr, rr * .9, [[0, 'rgba(104,116,148,.9)'], [.7, 'rgba(104,116,148,.6)'], [1, 'rgba(104,116,148,0)']]);
  for (const [px, py, rr] of puffs) blob(x, px - 1.5, py - 2.5, rr * .88, rr * .8, [[0, 'rgba(255,250,246,.95)'], [.62, 'rgba(244,240,240,.7)'], [1, 'rgba(240,236,238,0)']]);
  x.globalCompositeOperation = 'source-atop';
  let g = x.createLinearGradient(0, H * .25, 0, base); g.addColorStop(0, 'rgba(80,90,122,0)'); g.addColorStop(1, 'rgba(78,88,120,.6)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,186,140,.42)'); g.addColorStop(.55, 'rgba(255,186,140,0)'); g.addColorStop(1, 'rgba(60,70,110,.25)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'destination-out'; // flat base
  g = x.createLinearGradient(0, base - 4, 0, base + 10); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = g; x.fillRect(0, base - 4, W, H);
  return { c, w: W, h: H };
}

function buildMoon(dpr) {
  const R = 150, { c, x } = mk(R * 2, R * 2, dpr), r = prng(4);
  x.translate(R, R); x.beginPath(); x.arc(0, 0, R, 0, TAU); x.clip();
  let g = x.createRadialGradient(-R * .35, -R * .35, R * .1, 0, 0, R);
  g.addColorStop(0, '#e9e8e3'); g.addColorStop(.7, '#c3c2bd'); g.addColorStop(1, '#9b9a96');
  x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2);
  [[-.3, -.25, .34], [.05, -.35, .22], [.2, .05, .26], [-.15, .25, .2], [-.45, .2, .16], [.35, -.1, .15], [.1, .45, .12]].forEach(([mx, my, mr]) => {
    for (let i = 0; i < 4; i++) blob(x, (mx + (r() - .5) * mr * .6) * R, (my + (r() - .5) * mr * .6) * R, mr * R * (.6 + r() * .5), mr * R * (.5 + r() * .5), [[0, 'rgba(78,80,86,.34)'], [1, 'rgba(78,80,86,0)']]);
  });
  for (let i = 0; i < 900; i++) { x.fillStyle = r() < .5 ? 'rgba(40,40,44,.07)' : 'rgba(255,255,250,.06)'; const a = r() * TAU, d = Math.sqrt(r()) * R; x.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1 + r() * 2, 1 + r() * 2); }
  for (let i = 0; i < 110; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * R * .96, px = Math.cos(a) * d, py = Math.sin(a) * d, cr = R * (.006 + r() ** 4 * .06);
    const fore = Math.sqrt(Math.max(.15, 1 - (d / R) ** 2)); // squashed towards the limb
    blob(x, px + cr * .25, py + cr * .2, cr * 1.15, cr * 1.15 * fore, [[.55, 'rgba(255,255,248,.16)'], [1, 'rgba(255,255,248,0)']], a);
    blob(x, px - cr * .2, py - cr * .15, cr * .85, cr * .85 * fore, [[0, 'rgba(50,50,56,.22)'], [.8, 'rgba(50,50,56,.12)'], [1, 'rgba(50,50,56,0)']], a);
  }
  blob(x, R * .3, R * .38, R * .05, R * .05, [[0, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]); // Tycho
  g = x.createRadialGradient(0, 0, R * .55, 0, 0, R); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)');
  x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2);
  g = x.createLinearGradient(R * .05, 0, R, 0); g.addColorStop(0, 'rgba(2,3,8,0)'); g.addColorStop(.55, 'rgba(2,3,8,.55)'); g.addColorStop(1, 'rgba(2,3,8,.92)');
  x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2);
  return { c, R };
}

function buildMars(dpr) {
  const R = 150, { c, x } = mk(R * 2.2, R * 2.2, dpr), r = prng(9);
  x.translate(R * 1.1, R * 1.1);
  let g = x.createRadialGradient(0, 0, R * .96, 0, 0, R * 1.09); g.addColorStop(0, 'rgba(255,170,130,.35)'); g.addColorStop(1, 'rgba(255,140,100,0)');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 1.09, 0, TAU); x.fill();
  x.save(); x.beginPath(); x.arc(0, 0, R, 0, TAU); x.clip();
  g = x.createRadialGradient(-R * .35, -R * .3, R * .1, 0, 0, R);
  g.addColorStop(0, '#f0ab78'); g.addColorStop(.55, '#c2603a'); g.addColorStop(1, '#6e2614');
  x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2);
  for (let i = 0; i < 1200; i++) { x.fillStyle = r() < .5 ? 'rgba(70,24,12,.08)' : 'rgba(255,200,160,.06)'; x.fillRect((r() - .5) * R * 2, (r() - .5) * R * 2, 1 + r() * 3, 1 + r() * 2); }
  for (let i = 0; i < 46; i++) { const px = (r() - .5) * R * 1.7, py = (r() - .45) * R * 1.1, rr = R * (.04 + r() * .13); blob(x, px, py, rr, rr * (.45 + r() * .5), [[0, 'rgba(84,32,18,.26)'], [.6, 'rgba(84,32,18,.14)'], [1, 'rgba(84,32,18,0)']], (r() - .5) * .8); }
  for (let i = 0; i < 7; i++) blob(x, -R * .02 + i * R * .035, R * (-.28 + i * .08), R * (.17 - i * .015), R * (.12 - i * .01), [[0, 'rgba(66,26,16,.38)'], [1, 'rgba(66,26,16,0)']], .5); // Syrtis Major
  blob(x, R * .25, R * .55, R * .2, R * .14, [[0, 'rgba(255,214,180,.3)'], [1, 'rgba(255,214,180,0)']]); // Hellas
  blob(x, -R * .35, R * .04, R * .4, R * .05, [[0, 'rgba(70,26,16,.34)'], [1, 'rgba(70,26,16,0)']], -.08); // Valles Marineris
  blob(x, R * .05, -R * .9, R * .42, R * .16, [[0, 'rgba(255,250,245,.95)'], [.6, 'rgba(255,245,240,.6)'], [1, 'rgba(255,240,230,0)']]);
  g = x.createLinearGradient(R * .1, 0, R, 0); g.addColorStop(0, 'rgba(10,4,4,0)'); g.addColorStop(1, 'rgba(10,4,4,.85)');
  x.fillStyle = g; x.fillRect(-R, -R, R * 2, R * 2); x.restore();
  return { c, R: R * 1.1, body: R };
}

function buildEarthTex() { // tiles seamlessly both ways
  const W = 512, H = 256, { c, x } = mk(W, H), r = prng(21);
  const wrap = (px, py, rx, ry, stops, rot) => { for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) if (Math.abs(px + dx - W / 2) < W / 2 + rx && Math.abs(py + dy - H / 2) < H / 2 + rx) blob(x, px + dx, py + dy, rx, ry, stops, rot); };
  for (let k = 0; k < 5; k++) { // continents: clusters of tan and green
    const cx = r() * W, cy = r() * H;
    for (let i = 0; i < 16; i++) { const g = r() < .5; wrap(cx + (r() - .5) * 120, cy + (r() - .5) * 70, 8 + r() * 30, 6 + r() * 18, [[0, g ? 'rgba(86,108,62,.6)' : 'rgba(150,132,92,.55)'], [1, 'rgba(110,110,70,0)']], r() * 3); }
  }
  for (let i = 0; i < 140; i++) { const rx = 6 + r() * 42; wrap(r() * W, r() * H, rx, rx * (.1 + r() * .22), [[0, 'rgba(255,255,255,.62)'], [.5, 'rgba(255,255,255,.3)'], [1, 'rgba(255,255,255,0)']], (r() - .5) * .5); }
  for (let k = 0; k < 2; k++) { // cyclones
    const cx = r() * W, cy = H * (.25 + r() * .5);
    for (let i = 0; i < 18; i++) { const a = i * .55, d = 2 + i * 1.1; wrap(cx + Math.cos(a) * d, cy + Math.sin(a) * d * .6, 6 + i * .7, 3 + i * .3, [[0, 'rgba(255,255,255,.26)'], [1, 'rgba(255,255,255,0)']], a + 1.5); }
  }
  return { c, w: W, h: H };
}

function buildMilkyWay(W, H, dpr) {
  const { c, x } = mk(W, H, dpr), r = prng(33), d = Math.hypot(W, H);
  x.translate(W / 2, H / 2); x.rotate(-.55);
  for (let i = 0; i < 7; i++) blob(x, (r() - .5) * d * .9, (r() - .5) * 40, d * (.15 + r() * .2), 30 + r() * 40, [[0, 'rgba(170,180,255,.07)'], [1, 'rgba(170,180,255,0)']]);
  for (let i = 0; i < 4; i++) blob(x, (r() - .5) * d * .8, (r() - .5) * 14, d * (.08 + r() * .1), 6 + r() * 8, [[0, 'rgba(0,0,6,.25)'], [1, 'rgba(0,0,6,0)']]);
  for (let i = 0; i < 700; i++) {
    const u = (r() + r() + r() - 1.5) * 40;
    x.fillStyle = `rgba(230,235,255,${.15 + r() * .4})`; x.fillRect((r() - .5) * d, u, .6 + r() * .6, .6 + r() * .6);
  }
  return { c };
}

function buildPad(v, dpr) {
  const { W, H, padY, rx, h } = v, w = h * VW, { c, x } = mk(W, H, dpr), r = prng(5);
  const hz = padY - H * .055;
  // ground and distant land
  let g = x.createLinearGradient(0, hz, 0, H);
  g.addColorStop(0, '#6a6264'); g.addColorStop(.05, '#3b3734'); g.addColorStop(.35, '#1e1d1d'); g.addColorStop(1, '#0b0c0e');
  x.fillStyle = g; x.fillRect(0, hz, W, H - hz);
  g = x.createLinearGradient(0, 0, W * .45, 0); g.addColorStop(0, 'rgba(255,190,140,.5)'); g.addColorStop(1, 'rgba(255,190,140,0)');
  x.fillStyle = g; x.fillRect(0, hz, W * .45, H * .01);                         // sea glint under the sun
  x.fillStyle = '#4a4650'; x.beginPath(); x.moveTo(W * .35, hz + 1);
  for (let px = W * .35; px <= W + 4; px += 6) x.lineTo(px, hz - 1 - r() * 4 - Math.sin(px * .02) * 2);
  x.lineTo(W, hz + 1); x.closePath(); x.fill();
  // lightning masts and catenary wires (hazy, far)
  const mast = (mx, top, wd, col) => {
    x.strokeStyle = col; x.lineWidth = .8; x.beginPath();
    x.moveTo(mx - wd, padY - 2); x.lineTo(mx - wd * .3, top); x.moveTo(mx + wd, padY - 2); x.lineTo(mx + wd * .3, top);
    for (let yy = padY - 2; yy > top + 4; yy -= wd * 2.2) { const k = (padY - yy) / (padY - top), a = lerp(wd, wd * .3, k); x.moveTo(mx - a, yy); x.lineTo(mx + a, yy - wd * 2.2); }
    x.stroke(); x.beginPath(); x.moveTo(mx, top); x.lineTo(mx, top - 10); x.stroke();
  };
  const mL = rx - Math.min(W * .36, h * 1.5), mR = rx + Math.min(W * .4, h * 1.7), mTop = padY - h * 1.32;
  mast(mL, mTop, 3, 'rgba(70,72,84,.9)'); mast(mR, mTop + h * .05, 3, 'rgba(70,72,84,.9)');
  x.strokeStyle = 'rgba(40,40,50,.45)'; x.lineWidth = .6; x.beginPath();
  x.moveTo(mL, mTop - 10); x.quadraticCurveTo((mL + rx) / 2, mTop + h * .25, rx + w * 2.6, padY - h * 1.22);
  x.moveTo(mR, mTop + h * .05 - 10); x.quadraticCurveTo((mR + rx) / 2, mTop + h * .3, rx + w * 2.6, padY - h * 1.22); x.stroke();
  // water tower
  const wx = rx + Math.min(W * .47, h * 2.4);
  x.strokeStyle = 'rgba(64,64,74,.9)'; x.lineWidth = 1; x.beginPath(); x.moveTo(wx - 5, padY - 2); x.lineTo(wx - 2, padY - h * .32); x.moveTo(wx + 5, padY - 2); x.lineTo(wx + 2, padY - h * .32); x.stroke();
  blob(x, wx, padY - h * .35, 7, 5, [[0, '#6a6872'], [1, '#55535c']]);
  // concrete apron in perspective
  const aw = Math.min(W * .2, h * .95);
  g = x.createLinearGradient(0, padY - 6, 0, H); g.addColorStop(0, '#77736f'); g.addColorStop(.25, '#4b4947'); g.addColorStop(1, '#232325');
  x.fillStyle = g; x.beginPath(); x.moveTo(rx - aw, padY - 6); x.lineTo(rx + aw, padY - 6); x.lineTo(rx + aw * 3.2, H); x.lineTo(rx - aw * 3.2, H); x.closePath(); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.05)'; x.lineWidth = 1; x.beginPath();
  for (let i = -3; i <= 3; i++) { x.moveTo(rx + i * aw / 3, padY - 6); x.lineTo(rx + i * aw * 3.2 / 3, H); }
  x.stroke();
  x.fillStyle = 'rgba(230,180,60,.35)'; x.fillRect(rx - aw, padY - 6, aw * 2, 1.2);
  // flame trench
  g = x.createLinearGradient(0, padY - 2, 0, padY + h * .1); g.addColorStop(0, '#050506'); g.addColorStop(1, 'rgba(5,5,6,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(rx - w * 1.3, padY - 2); x.lineTo(rx + w * 1.3, padY - 2); x.lineTo(rx + w * 2.2, padY + h * .1); x.lineTo(rx - w * 2.2, padY + h * .1); x.closePath(); x.fill();
  // launch mount
  const my = padY - h * .07;
  g = x.createLinearGradient(0, my, 0, padY); g.addColorStop(0, '#4b4f56'); g.addColorStop(.15, '#2a2d33'); g.addColorStop(1, '#16181b');
  x.fillStyle = g; x.fillRect(rx - w * 1.7, my + h * .03, w * 3.4, h * .016);
  x.fillRect(rx - w * 1.6, my + h * .03, w * .45, h * .04); x.fillRect(rx + w * 1.15, my + h * .03, w * .45, h * .04);
  x.fillStyle = '#1d1f23'; x.fillRect(rx - w * .8, my + h * .006, w * .2, h * .028); x.fillRect(rx + w * .6, my + h * .006, w * .2, h * .028);
  // tower (fixed service structure): lattice with a warm rim from the dawn sun
  const tx = rx + w * 1.9, tw = Math.max(10, h * .11), top = padY - h * 1.2;
  g = x.createLinearGradient(tx, 0, tx + tw, 0); g.addColorStop(0, '#3a302a'); g.addColorStop(1, '#17181b');
  x.fillStyle = g; x.fillRect(tx, top, 2, padY - top); x.fillRect(tx + tw - 2, top, 2, padY - top);
  x.strokeStyle = '#2a2622'; x.lineWidth = .9; x.beginPath();
  for (let yy = padY; yy > top + 2; yy -= tw * 1.05) { x.moveTo(tx, yy); x.lineTo(tx + tw, yy - tw * 1.05); x.moveTo(tx + tw, yy); x.lineTo(tx, yy - tw * 1.05); x.moveTo(tx, yy); x.lineTo(tx + tw, yy); }
  x.stroke();
  for (let yy = padY - tw * 4.2; yy > top; yy -= tw * 4.2) { x.fillStyle = '#25221f'; x.fillRect(tx - 2, yy, tw + 4, 2.2); }
  x.fillStyle = 'rgba(255,176,120,.55)'; x.fillRect(tx, top, .9, padY - top);
  x.fillStyle = '#1d1c1d'; x.fillRect(tx - 3, padY - h * .1, tw + 8, h * .1);
  x.strokeStyle = '#2a2622'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(tx + tw / 2, top); x.lineTo(tx + tw / 2, top - h * .16); x.stroke();
  // floodlights
  for (const fx of [rx - aw * 1.6, rx + aw * 2.1]) {
    x.fillStyle = '#26262a'; x.fillRect(fx - .8, padY + h * .02 - 18, 1.6, 18);
    blob(x, fx, padY + h * .02 - 18, 16, 16, [[0, 'rgba(255,236,200,.75)'], [.15, 'rgba(255,220,170,.3)'], [1, 'rgba(255,210,160,0)']]);
  }
  return { c, tx, tw, top, beacons: [[tx + tw / 2, top - h * .16], [mL, mTop - 10], [mR, mTop + h * .05 - 10]] };
}

// ---------- scenery ----------
const CLOUDS = (() => {
  const r = prng(77);
  return Array.from({ length: 18 }, (_, i) => ({ a: .018 + (i / 18) * .1 + r() * .008, x: r() * 1.3 - .15, s: .55 + r() * 1.1, k: [2, 0, 3, 1, 2, 0][i % 6], d: .75 + r() * .5, al: .75 + r() * .25 }));
})();
const EARTH = [ // q, top (× view span from viewTop), radius (× B, log), centre x (× W), sunrise glint
  [.15, 1.3, 3.4, .5, 0], [.2, .98, 3.2, .5, .6], [.28, .8, 2.4, .5, 1], [.4, .72, 1.5, .5, .8], [.5, .68, .8, .5, .4],
  [.6, .64, .34, .5, .1], [.7, .7, .17, .42, 0], [.8, .8, .075, .34, 0], [.9, .86, .04, .3, 0], [1, .9, .028, .28, 0], [1.14, 1.1, .008, .26, 0]];
const MOON = [[.5, .14, .012, .62, 0], [.6, .16, .035, .62, 1], [.7, .2, .1, .6, 1], [.78, .24, .24, .58, 1], [.8, .26, .3, .58, 1], [.86, .62, .46, .62, 1], [.93, 1.5, .55, .66, 1]];
const MARS = [[.84, .2, .012, .36, 0], [.88, .21, .03, .36, 1], [.95, .24, .12, .38, 1], [1, .27, .24, .4, 1], [1.07, .62, .38, .42, 1], [1.15, 1.6, .5, .45, 1]];

function cloudsDraw(ctx, v, front) {
  const U = Math.min(v.W, 560) / 360;
  for (const cd of CLOUDS) {
    if ((cd.s > 1.25 && cd.a > .03) !== front) continue;
    const sp = memo(`c${cd.k}@${v.dpr}`, () => buildCloud(cd.k, v.dpr));
    const y = v.ry + (v.sy(cd.a) - v.ry) * cd.d, cw = sp.w * cd.s * U, ch = sp.h * cd.s * U;
    if (y < -ch || y - ch > v.H) continue;
    const span = v.W + cw * 2, xx = ((cd.x * v.W + v.t * 5 * cd.d) % span + span) % span - cw;
    ctx.globalAlpha = cd.al * (1 - ss(.1, .16, v.q)) * (front ? .92 : .85);
    ctx.drawImage(sp.c, xx, y - ch * .78, cw, ch);
  }
  ctx.globalAlpha = 1;
}

function drawnEarth(ctx, v, cx, cy, R) {
  const { W, H } = v;
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
  let g = ctx.createRadialGradient(cx - R * .4, cy - R * .5, 0, cx, cy, R);
  g.addColorStop(0, '#24609f'); g.addColorStop(.6, '#123f7a'); g.addColorStop(1, '#0a2a58');
  ctx.fillStyle = g; ctx.fillRect(Math.max(-10, cx - R), cy - R, Math.min(W + 20, 2 * R), 2 * R);
  const tex = memo('etex', buildEarthTex), thh = Math.min(2 * R, H - (cy - R) + 4), tw = Math.max(thh * 2, Math.min(2 * R, W * 1.4));
  const ox = ((v.t * 3) % tw + tw) % tw, x0 = Math.max(cx - R, -tw) - ox;
  ctx.globalAlpha = .62;
  for (let xx = x0; xx < Math.min(W, cx + R); xx += tw) ctx.drawImage(tex.c, xx, cy - R, tw, thh);
  ctx.globalAlpha = 1;
  const hz = Math.min(R * .14, 70);
  g = ctx.createRadialGradient(cx, cy, R - hz, cx, cy, R);
  g.addColorStop(0, 'rgba(110,180,255,0)'); g.addColorStop(.75, 'rgba(120,190,255,.32)'); g.addColorStop(1, 'rgba(215,240,255,.85)');
  ctx.fillStyle = g; ctx.fillRect(Math.max(-10, cx - R), cy - R, Math.min(W + 20, 2 * R), Math.min(2 * R, H - (cy - R) + 10));
  g = ctx.createLinearGradient(cx - R * .2, 0, cx + R, 0); g.addColorStop(0, 'rgba(0,2,10,0)'); g.addColorStop(1, `rgba(0,2,10,${R > W ? .35 : .8})`);
  ctx.fillStyle = g; ctx.fillRect(cx - R * .2, cy - R, R * 1.2, 2 * R);
  ctx.restore();
}

function drawEarth(ctx, v) {
  if (v.q < .15 || v.q > 1.14) return;
  const { W, H } = v, B = Math.min(Math.max(W, H * .62), H * .95), span = v.viewBottom - v.viewTop;
  const [top, rk, cxk, glint] = keyed(EARTH, v.q, [1]);
  const R = rk * B, cx = W * cxk, cy = v.viewTop + top * span + R;
  if (cy - R > H + 30) return;
  const th = cl(R * .035, 7, 30);
  let g = ctx.createRadialGradient(cx, cy, R * .985, cx, cy, R + th);
  const near = ss(.3, 1, R / B); g.addColorStop(0, `rgba(150,196,246,${.24 + .3 * near})`); g.addColorStop(.35, `rgba(100,156,236,${.1 + .13 * near})`); g.addColorStop(1, 'rgba(40,90,220,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R + th, 0, TAU); ctx.fill();
  const real = pic('earth');
  if (real) {
    ctx.save(); ctx.translate(cx, cy); if (!v.reduced) ctx.rotate(Math.sin(v.t * .02) * .03);
    if (near < 1) ctx.drawImage(graded('earth', real, 1, EARTH_TONE), -R, -R, R * 2, R * 2); // small and far, it is graded like the others
    if (near > 0) { ctx.globalAlpha = near; ctx.drawImage(real, -R, -R, R * 2, R * 2); ctx.globalAlpha = 1; }
    const top = pic('earth-limb'); // from high up the whole globe takes over
    if (top && near > 0) { ctx.globalAlpha = near; ctx.drawImage(top, -R * LIMB.w / 2, -R, R * LIMB.w, R * LIMB.h); ctx.globalAlpha = 1; }
    if (near > 0) { ctx.fillStyle = `rgba(118,132,150,${.2 * near})`; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill(); } // the air between takes some of the colour out
    ctx.restore();
    g = ctx.createRadialGradient(cx, cy, R - Math.min(R * .16, 70), cx, cy, R);
    g.addColorStop(0, 'rgba(140,186,236,0)'); g.addColorStop(.6, `rgba(150,192,238,${.2 * near})`); g.addColorStop(1, `rgba(200,224,250,${.12 + .5 * near})`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
  } else drawnEarth(ctx, v, cx, cy, R);
  if (glint > .01) { // orbital sunrise on the limb
    const gx = W * .16, dx = gx - cx, gy = Math.abs(dx) < R ? cy - Math.sqrt(R * R - dx * dx) : cy;
    ctx.globalCompositeOperation = 'lighter';
    blob(ctx, gx, gy, W * .5, W * .1, [[0, `rgba(255,214,160,${.55 * glint})`], [.25, `rgba(255,160,90,${.22 * glint})`], [1, 'rgba(255,120,60,0)']]);
    blob(ctx, gx, gy, W * .05, W * .03, [[0, `rgba(255,255,240,${.9 * glint})`], [1, 'rgba(255,240,200,0)']]);
    ctx.globalCompositeOperation = 'source-over';
  }
}

// ---------- one light for everything ----------
// The colour each place throws on the scene: the haze round its world, the grade over the whole picture, and the lamps
// and edges of the console all come from here, so they change together as the flight goes on.
const TONES = [[0, 255, 186, 134], [.05, 214, 186, 186], [.12, 142, 186, 238], [.45, 138, 184, 240], [.62, 166, 188, 226], [.8, 196, 200, 208], [.88, 218, 178, 154], [1, 236, 150, 108]];
const WORLD_TONE = { jupiter: [234, 190, 152], saturn: [232, 208, 160], neptune: [124, 162, 246], star: [255, 142, 98], nebula: [216, 192, 214], hole: [244, 178, 132], barred: [198, 196, 236], spiral: [170, 192, 246], edge: [234, 204, 170], elliptical: [244, 214, 176], ring: [160, 196, 250], irregular: [206, 176, 226], pair: [190, 184, 240], quasar: [170, 206, 255] };
const toneOf = i => WORLD_TONE[worldAt(i, flight).kind] || [236, 150, 108];
export function tone(q) {
  if (q <= 1) return keyed(TONES, q);
  const i = worldIndex(q), k = ss(.35, .85, (q - worldAt(i, flight).p) / LEG), a = toneOf(i), b = toneOf(i + 1); return a.map((v, n) => lerp(v, b[n], k));
}
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
// A planet picture as this camera would see it: a little soft, its shadows sunk into the dark of the scene, the air
// or dust in front of it washing the lit edge. The bare picture is sharper and more even than anything near it.
function graded(name, im, disc, col) {
  return memo(`g-${name}`, () => {
    const N = 420, small = mk(N * .62, N * .62), { c, x } = mk(N, N), R = N / 2, d = R * disc;
    small.x.imageSmoothingQuality = x.imageSmoothingQuality = 'high'; small.x.drawImage(im, 0, 0, N * .62, N * .62);
    x.drawImage(small.c, 0, 0, N, N); x.globalCompositeOperation = 'source-atop';
    x.fillStyle = rgba(col.map(v => v * .5), .2); x.fillRect(0, 0, N, N);
    let g = x.createRadialGradient(R - d * .6, R - d * .5, d * .3, R - d * .6, R - d * .5, d * (disc === 1 ? 1.85 : 4.2)); // the one sun, upper left
    g.addColorStop(0, 'rgba(8,11,19,0)'); g.addColorStop(.42, 'rgba(8,11,19,.12)'); g.addColorStop(.74, 'rgba(8,11,19,.72)'); g.addColorStop(1, 'rgba(8,11,19,.94)'); x.fillStyle = g; x.fillRect(0, 0, N, N);
    if (disc === 1) { g = x.createRadialGradient(R + d * .2, R + d * .16, d * .8, R + d * .2, R + d * .16, d * 1.27); g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, .62)); x.fillStyle = g; x.fillRect(0, 0, N, N); }
    return { c };
  }).c;
}
function haze(ctx, x, y, R, col, a) { // light scattered round it, strongest on the side of the sun
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, x - R * .22, y - R * .18, R * 2.3, R * 2.3, [[0, rgba(col, .3 * a)], [.36, rgba(col, .2 * a)], [.62, rgba(col, .06 * a)], [1, rgba(col, 0)]]);
  ctx.globalCompositeOperation = 'source-over';
}
const EARTH_TONE = [150, 188, 236], MOON_TONE = [188, 194, 206], MARS_TONE = [236, 150, 108];
function drawBody(ctx, v, rows, sprite) {
  const [yk, rk, xk, a] = keyed(rows, v.q, [1]), col = sprite === 'mars' ? MARS_TONE : MOON_TONE;
  const real = pic(sprite), s = real ? { c: graded(sprite, real, 1, col), R: 1 } : memo(sprite + v.dpr, () => (sprite === 'moon' ? buildMoon : buildMars)(v.dpr));
  const B = Math.min(Math.max(v.W, v.H * .62), v.H * .95), R = rk * B, span = v.viewBottom - v.viewTop;
  const x = v.W * xk, y = v.viewTop + yk * span, k = R / (s.body || s.R);
  if (y - s.R * k > v.H) return;
  haze(ctx, x, y, R, col, a * (sprite === 'mars' ? 1 : .6));
  ctx.globalAlpha = a; ctx.drawImage(s.c, x - s.R * k, y - s.R * k, s.R * 2 * k, s.R * 2 * k); ctx.globalAlpha = 1;
}

// ---------- past Mars ----------
// Each world comes up small, is reached large in the upper half, then falls away behind: [leg, y (× view), size, alpha].
const PASS = [[-1, .17, .012, 0], [-.85, .18, .02, 1], [-.4, .21, .13, 1], [0, .29, 1, 1], [.32, .62, 1.5, 1], [.72, 1.75, 1.9, 1]];
const SIZE = { jupiter: .25, saturn: .46, neptune: .22, star: .13, nebula: .62, hole: .56, edge: .5, elliptical: .5, quasar: .52 }; // the rest: .5
const PIC = { jupiter: 1, saturn: .44, neptune: 1 }; // drawn from a picture; the share of it the globe itself takes
let flight = 1;
const deep = new Map(); // world number -> { c: picture once finished, at, stop }
export function newFlight(seed) { flight = seed; clearDeep(); }
function clearDeep() { for (const d of deep.values()) d.stop?.(); deep.clear(); }
function deepPic(i, w, v) {
  let d = deep.get(i);
  if (!d) {
    if (deep.size > 5) for (const [k, o] of deep) if (k < i - 2) { o.stop?.(); deep.delete(k); }
    d = { c: null, at: 0 }; deep.set(i, d);
    d.stop = build(w.kind, w.seed || 1, v.W >= 720 ? 640 : 480, c => { d.c = c; d.at = -1; });
  }
  if (d.c && d.at < 0) d.at = v.t;
  return d;
}
function drawWorld(ctx, v, i) {
  const w = worldAt(i, flight), u = (v.q - w.p) / LEG; if (u <= -1 || u >= .72) return;
  const [yk, rk, a] = keyed(PASS, u, [1]), B = Math.min(Math.max(v.W, v.H * .62), v.H * .95), span = v.viewBottom - v.viewTop;
  const R = rk * (SIZE[w.kind] || .5) * B, x = v.W * (i % 2 ? .6 : .52) , y = v.viewTop + yk * span; if (y - R > v.H) return;
  if (w.kind === 'star') { // a red dwarf: small, dim and restless
    const f = 1 + (v.reduced ? 0 : .03 * Math.sin(v.t * 2.3) + .02 * Math.sin(v.t * 5.1)); ctx.globalAlpha = a; ctx.globalCompositeOperation = 'lighter';
    blob(ctx, x, y, R * 5 * f, R * 5 * f, [[0, 'rgba(255,120,60,.55)'], [.3, 'rgba(255,80,36,.2)'], [1, 'rgba(255,60,30,0)']]);
    ctx.globalCompositeOperation = 'source-over';
    blob(ctx, x, y, R, R, [[0, '#fff0d8'], [.55, '#ffbf86'], [.86, '#ff7a3c'], [.97, 'rgba(230,70,30,.9)'], [1, 'rgba(200,50,20,0)']]); ctx.globalAlpha = 1; return;
  }
  let im, fade = 1;
  if (PIC[w.kind]) { im = pic(w.kind); if (im) im = graded(w.kind, im, PIC[w.kind], toneOf(i)); } else { const d = deepPic(i, w, v); im = d.c; fade = im ? ss(0, .6, v.t - d.at) : 0; }
  if (!im) { blob(ctx, x, y, Math.max(3, R * .5), Math.max(3, R * .5), [[0, `rgba(220,230,255,${.5 * a})`], [1, 'rgba(200,215,255,0)']]); return; } // still being drawn: a far glow
  haze(ctx, x, y, R * (PIC[w.kind] || .62), toneOf(i), a * fade * (PIC[w.kind] ? .9 : .6));
  ctx.save(); ctx.globalAlpha = a * fade * (PIC[w.kind] || w.kind === 'hole' ? 1 : .82); ctx.translate(x, y);
  if (!PIC[w.kind] && w.kind !== 'hole') { ctx.globalCompositeOperation = 'lighter'; if (!v.reduced) ctx.rotate(v.t * .008); }
  ctx.drawImage(im, -R, -R, R * 2, R * 2); ctx.restore();
}
// Outside our galaxy the background is not stars but other galaxies, far off.
function buildField(W, H, dpr) {
  const { c, x } = mk(W, H, dpr), r = prng(61);
  for (let i = 0; i < W * H / 5200; i++) {
    const s = 1.2 + r() ** 3 * 7, t = r(), col = t < .45 ? '255,226,190' : t < .85 ? '190,212,255' : '255,190,170', px = r() * W, py = r() * H, a = .25 + r() * .5;
    blob(x, px, py, s, s * (.25 + r() * .7), [[0, `rgba(${col},${a})`], [.35, `rgba(${col},${a * .4})`], [1, `rgba(${col},0)`]], r() * 3);
  }
  return { c };
}
function drawFar(ctx, v) {
  const i = worldIndex(v.q);
  if (v.q > .9) { const n = worldAt(i + 2, flight); if (n.kind && !PIC[n.kind] && n.kind !== 'star') deepPic(i + 2, n, v); } // have the next picture ready in time
  if (v.q <= 1) return;
  drawWorld(ctx, v, i + 1); if (i > 6) drawWorld(ctx, v, i);
}

export function drawBack(ctx, v) {
  const { W, H, q } = v;
  if (v.starA > .01) { // Milky Way band, drifting with the far stars
    const mw = memo(`mw${W}x${H}@${v.dpr}`, () => buildMilkyWay(W, H, v.dpr)), oy = ((v.starShift * .3) % H + H) % H;
    const out = ss(2.12, 2.4, q); // leaving the Milky Way
    ctx.globalAlpha = v.starA * (1 - out); if (out < 1) { ctx.drawImage(mw.c, 0, oy - H, W, H); ctx.drawImage(mw.c, 0, oy, W, H); }
    if (out > 0) { const fl = memo(`gf${W}x${H}@${v.dpr}`, () => buildField(W, H, v.dpr)), fy = ((v.starShift * .12) % H + H) % H; ctx.globalAlpha = out; ctx.drawImage(fl.c, 0, fy - H, W, H); ctx.drawImage(fl.c, 0, fy, W, H); }
    ctx.globalAlpha = 1;
  }
  const dawn = 1 - ss(.02, .12, q);
  if (dawn > 0) { // low sun on the left horizon
    const sx = W * .12, sy = v.padY - H * .055 + v.shift;
    blob(ctx, sx, sy, W * .9, H * .32, [[0, `rgba(255,206,150,${.55 * dawn})`], [.4, `rgba(255,170,120,${.18 * dawn})`], [1, 'rgba(255,150,100,0)']]);
    blob(ctx, sx, sy - 2, 9, 9, [[0, `rgba(255,252,236,${dawn})`], [.6, `rgba(255,236,190,${.8 * dawn})`], [1, 'rgba(255,220,170,0)']]);
  }
  if (q > .25) blob(ctx, -W * .05, v.viewTop, W * .7, W * .7, [[0, `rgba(255,236,210,${.1 * ss(.25, .4, q)})`], [1, 'rgba(255,236,210,0)']]);
  const haze = ss(.05, .1, q) * (1 - ss(.18, .26, q));
  if (haze > 0) { const g = ctx.createLinearGradient(0, H * .5, 0, H); g.addColorStop(0, 'rgba(110,170,240,0)'); g.addColorStop(1, `rgba(130,190,255,${.4 * haze})`); ctx.fillStyle = g; ctx.fillRect(0, H * .5, W, H * .5); }
  if (q > .84) drawFar(ctx, v);
  if (q > .84 && q < 1.15) drawBody(ctx, v, MARS, 'mars');
  if (q > .5 && q < .95) drawBody(ctx, v, MOON, 'moon');
  drawEarth(ctx, v);
  if (q < .16) cloudsDraw(ctx, v, false);
}

export function drawPad(ctx, v) {
  if (v.shift > v.H * 1.1) return;
  const P = memo(`pad${v.W}x${v.H}@${v.dpr}:${v.padY | 0}:${v.h | 0}`, () => buildPad(v, v.dpr));
  ctx.drawImage(P.c, 0, v.shift, v.W, v.H);
  const w = v.h * VW, by = v.padY - v.h * .07 + v.shift, k = 1 - .88 * ss(0, 1, v.arms);
  const arm = (yOff, th, cab) => { // swing arms: foreshortened as they rotate away
    const y = by - v.h * yOff, x0 = P.tx, len = (x0 - (v.rx + w * .5)) * k;
    ctx.fillStyle = '#2b2724'; ctx.fillRect(x0 - len, y, len, th);
    ctx.strokeStyle = 'rgba(255,190,140,.25)'; ctx.lineWidth = .6; ctx.beginPath(); ctx.moveTo(x0 - len, y); ctx.lineTo(x0, y); ctx.stroke();
    if (cab) { ctx.fillStyle = '#d9dcdf'; ctx.fillRect(x0 - len - 1, y - th * 1.2, Math.min(len, w * .55), th * 2.2); }
  };
  arm(.86, v.h * .022, true); arm(.52, v.h * .012, false); arm(.2, v.h * .012, false);
  const on = Math.sin(v.t * 3.2) > .55;
  for (const [bx, byy] of P.beacons) blob(ctx, bx, byy + v.shift, on ? 6 : 3, on ? 6 : 3, [[0, `rgba(255,70,60,${on ? .95 : .35})`], [1, 'rgba(255,40,40,0)']]);
}

export function drawFront(ctx, v) { if (v.q < .16) cloudsDraw(ctx, v, true); }
// Build the big scenery sprites ahead of the climb, one per idle slice, under the same memo keys the draw path uses.
let warmTok = 0;
export function prewarm({ W, H, dpr }) {
  const tok = ++warmTok;
  loadPictures(); loadRocket();
  const jobs = [[`mw${W}x${H}@${dpr}`, () => buildMilkyWay(W, H, dpr)]];
  const idle = fn => typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 50);
  const step = () => {
    if (tok !== warmTok) return;
    const j = jobs.shift(); if (!j) return;
    if (!cache.has(j[0])) memo(j[0], j[1]);
    if (jobs.length) idle(step);
  };
  idle(step);
}
export const cool = () => { warmTok++; clearDeep(); }; // the game closed: drop whatever has not been built yet
export const fontsReady = useFont;

export const rocket = {
  id: 'rocket', title: 'Math', layers: [], milestones: MILESTONES,
  sky, tone, drawVehicle, drawBack, drawPad, drawFront, fontsReady, prewarm, cool, newFlight,
};
export default rocket;
