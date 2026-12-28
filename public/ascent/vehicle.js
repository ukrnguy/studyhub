// The rocket and its exhaust. rocket.js decides where they go.
// The body is path-traced ahead of time by tools/ascent-rocket.py: 32 steps of half a turn, once in sunlight, once
// under an open sky and once in the light of its own engines. Each frame mixes the three for the height it is at.
// Until those pictures have loaded, or if they never do, the hull is lit pixel by pixel here instead.
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
export const VW = .093, NOZ = .545; // body width / height; nozzle exit below the centre (x h)
const RB = VW / 2, RF = VW * .67, PITCH = .3; // tank and fairing radius (x h); the camera looks slightly up at it
const TW = 512; // texture columns round the body

function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
function noise(seed) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }

const radius = y => { // of the hull at height y (-.5 nose, .5 tail)
  if (y < -.39) return RF * Math.pow(Math.max(0, 1 - ((-.39 - y) / .11) ** 2), .62);
  if (y < -.3) return RF;
  if (y < -.268) return lerp(RF, RB, ss(-.3, -.268, y));
  if (y < .455) return RB;
  return lerp(RB, RB * 1.08, ss(.455, .5, y));
};

function paint(rows, named) { // the hull unrolled: x is the angle, y the height
  const c = canvas(TW, rows), x = c.getContext('2d', { willReadFrequently: true }), r = noise(11), Y = k => (k + .5) * rows, px = rows / 340;
  x.fillStyle = '#e9ebee'; x.fillRect(0, 0, TW, rows);
  for (let i = 0; i < 26; i++) { x.fillStyle = r() < .5 ? 'rgba(150,160,172,.07)' : 'rgba(255,255,255,.12)'; x.fillRect(r() * TW, r() * rows, 20 + r() * 90, rows * (.04 + r() * .1)); }
  const ring = (k, a, w = 1) => { x.fillStyle = `rgba(30,38,50,${a})`; x.fillRect(0, Y(k), TW, Math.max(1, w * px)); };
  [-.45, -.355, -.21, -.155, .05, .14, .23, .32, .41].forEach(k => ring(k, .26));
  ring(-.3, .42, 1.5); ring(-.268, .5, 2);
  for (const a of [0, TW / 2]) { x.fillStyle = 'rgba(30,38,50,.32)'; x.fillRect(a, 0, 3, Y(-.3)); } // the two halves of the fairing
  x.fillStyle = '#1c2025'; x.fillRect(0, Y(-.105), TW, Y(-.035) - Y(-.105)); // carbon interstage
  for (let i = 0; i < 24; i++) { x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(i * TW / 24, Y(-.105), 6, Y(-.035) - Y(-.105)); }
  x.fillStyle = '#ff7a2f'; x.fillRect(0, Y(-.035), TW, rows * .011); x.fillRect(0, Y(-.334), TW, rows * .007);
  for (const a of [TW * .02, TW * .52]) { x.fillStyle = '#aab2bb'; x.fillRect(a, Y(-.02), 15, Y(.46) - Y(-.02)); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(a + 15, Y(-.02), 5, Y(.46) - Y(-.02)); } // cable ducts
  if (named) for (const a of [TW * .375, TW * .875]) { // between the legs
    x.save(); x.translate(a, Y(.14)); x.scale(TW / (TAU * RB * rows), 1); x.rotate(-Math.PI / 2);
    x.font = `700 ${rows * VW * .42}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#1a2330'; x.fillText('S T U D Y H U B', 0, 0); x.restore();
  }
  const g = x.createLinearGradient(0, Y(.16), 0, Y(.48)); // soot, thicker towards the engines
  g.addColorStop(0, 'rgba(58,48,42,0)'); g.addColorStop(.6, 'rgba(58,48,42,.2)'); g.addColorStop(1, 'rgba(40,33,28,.66)'); x.fillStyle = g; x.fillRect(0, Y(.16), TW, rows);
  for (let i = 0; i < 44; i++) { const sy = Y(.2 + r() * .2); x.fillStyle = `rgba(44,36,30,${.05 + r() * .13})`; x.fillRect(r() * TW, sy, 3 + r() * 16, Y(.47) - sy); }
  x.fillStyle = '#22252a'; x.fillRect(0, Y(.468), TW, rows);
  return x.getImageData(0, 0, TW, rows).data;
}

function build(h, dpr, named) {
  const H = Math.round(h * dpr), W = Math.ceil(H * RF * 2) + 4, c = canvas(W, H + 2), x = c.getContext('2d');
  const n = W * (H + 2), tex = paint(H, named), im = x.createImageData(W, H + 2);
  const px = [], S = [-.66, -.3, .69], V = [-.33, -.15, .93]; // to the sun; halfway between sun and eye
  for (let j = 0; j < H; j++) {
    const y = (j + .5) / H - .5, R = radius(y), rp = R * H, slope = (radius(y + .004) - radius(y - .004)) / .008;
    for (let i = 0; i < W; i++) {
      const sx = i + .5 - W / 2, cover = cl(rp - Math.abs(sx) + .5, 0, 1); if (cover <= 0 || rp < .2) continue;
      const s = cl(sx / rp, -1, 1), z = Math.sqrt(1 - s * s), ty = y + z * R * PITCH; // rings bow upwards: seen from below
      if (ty > .5) continue;
      const q = 1 / Math.hypot(1, slope), nx = s * q, ny = -slope * q, nz = z * q;
      const sun = Math.max(0, (nx * S[0] + ny * S[1] + nz * S[2]) * 1.05), hv = Math.max(0, nx * V[0] + ny * V[1] + nz * V[2]);
      const edge = (1 - z) ** 3, tail = Math.exp(-(.5 - ty) / .11), seam = 1 - .4 * Math.exp(-Math.max(0, ty + .268) / .012) * (ty > -.268 ? 1 : 0);
      px.push({ o: (j * W + i) * 4, a: Math.round(cover * cl((.5 - ty) * H + .5, 0, 1) * 255), u: Math.asin(s) / TAU * TW, r: Math.min(H - 1, Math.max(0, Math.round((ty + .5) * H - .5))) * TW,
        d: sun * seam, k: (.55 + .45 * z) * seam, p: hv ** 46 * .5 + hv ** 9 * .1, e: edge * (s > 0 ? 1 : .35), g: tail * (.55 + .45 * z) });
    }
  }
  const m = px.length, F = k => Float32Array.from(px, v => v[k]);
  return { h, dpr, named, c, x, im, tex, W, H, m, o: Int32Array.from(px, v => v.o), al: Uint8Array.from(px, v => v.a), r: Int32Array.from(px, v => v.r),
    u: F('u'), d: F('d'), k: F('k'), p: F('p'), e: F('e'), g: F('g'), n };
}

// sun, sky: light colours. glow: engine light, 0 to about 1.5.
function shade(b, roll, sun, sky, glow, gc) {
  const { tex, im, m, o, al, r, u, d, k, p, e, g } = b, out = im.data, off = (roll / TAU * TW % TW + TW) % TW;
  for (let i = 0; i < m; i++) {
    const t = (r[i] + (u[i] + off + TW & TW - 1)) * 4, q = o[i], D = d[i], K = k[i], E = e[i], P = p[i] * 255, G = g[i] * glow;
    out[q] = tex[t] * (D * sun[0] + K * sky[0] + G * gc[0]) + P * sun[0] + E * 90 * sky[0] + G * gc[0] * 26;
    out[q + 1] = tex[t + 1] * (D * sun[1] + K * sky[1] + G * gc[1]) + P * sun[1] + E * 120 * sky[1] + G * gc[1] * 26;
    out[q + 2] = tex[t + 2] * (D * sun[2] + K * sky[2] + G * gc[2]) + P * sun[2] + E * 170 * sky[2] + G * gc[2] * 26;
    out[q + 3] = al[i];
  }
  b.x.putImageData(im, 0, 0);
}

let hull = null, fontsOk = false;
export const useFont = () => { fontsOk = true; };

const quad = (x, a) => { x.beginPath(); a.forEach(([i, j], n) => (n ? x.lineTo(i, j) : x.moveTo(i, j))); x.closePath(); x.fill(); };
const grey = (v, warm = 0) => `rgb(${cl(v + warm * 1.3, 0, 255) | 0},${cl(v * 1.03 + warm * .6, 0, 255) | 0},${cl(v * 1.1 + warm * .2, 0, 255) | 0})`;
const lit = a => .28 + .95 * Math.max(0, Math.sin(a) * -.66 + Math.cos(a) * .69); // the same sun, for flat parts facing angle a

function fins(x, h, roll, front) { // four grid fins, standing out from the interstage
  for (let i = 0; i < 4; i++) {
    const a = -roll + TAU * (i / 4 + .125), s = Math.sin(a), c = Math.cos(a); if (c > 0 !== front) continue;
    const r0 = RB * h * .98, r1 = r0 + h * .034, t = h * .017, y0 = -h * .083, th = h * .0085;
    const P = (r, k, dy) => [s * r + c * k, y0 - (c * r - s * k) * PITCH + dy];
    x.fillStyle = grey(30); quad(x, [P(r0, -t, 0), P(r1, -t, 0), P(r1, t, 0), P(r0, t, 0)]);
    x.fillStyle = grey(62 * lit(a) + 22); quad(x, [P(r1, -t, 0), P(r1, t, 0), P(r1, t, th), P(r1, -t, th)]);
    x.strokeStyle = 'rgba(170,184,204,.5)'; x.lineWidth = .5; x.beginPath();
    for (let j = -1; j <= 1; j++) { x.moveTo(...P(r0, t * j * .9, 0)); x.lineTo(...P(r1, t * j * .9, 0)); }
    x.moveTo(...P((r0 + r1) / 2, -t, 0)); x.lineTo(...P((r0 + r1) / 2, t, 0)); x.stroke();
  }
}
function legs(x, h, roll, front, glow) { // four folded landing legs
  for (let i = 0; i < 4; i++) {
    const a = -roll + TAU * i / 4, c = Math.cos(a); if (c > 0 !== front) continue;
    const P = (da, k, r) => [Math.sin(a + da) * RB * h * r, h * k - Math.cos(a + da) * RB * h * r * PITCH];
    const g = x.createLinearGradient(0, h * .27, 0, h * .49), v = 58 * lit(a) + 10;
    g.addColorStop(0, grey(v + 16)); g.addColorStop(1, grey(v * .8, 90 * glow)); x.fillStyle = g;
    quad(x, [P(-.07, .275, 1.03), P(.07, .275, 1.03), P(.34, .475, 1.17), P(.3, .492, 1.17), P(-.3, .492, 1.17), P(-.34, .475, 1.17)]);
    x.strokeStyle = `rgba(210,222,240,${.3 * lit(a)})`; x.lineWidth = .7; x.beginPath(); x.moveTo(...P(-.07, .275, 1.04)); x.lineTo(...P(-.33, .478, 1.18)); x.stroke();
  }
}
function engines(x, h, roll, glow) { // the dark base plate and nine bells, the far ones first
  const R = RB * h * 1.08, by = h * .5, n = [];
  const g = x.createRadialGradient(0, by, 0, 0, by, R); g.addColorStop(0, grey(26, 150 * glow)); g.addColorStop(1, grey(20, 60 * glow));
  x.fillStyle = g; x.beginPath(); x.ellipse(0, by, R, R * PITCH, 0, 0, TAU); x.fill();
  for (let i = 0; i < 8; i++) { const a = -roll + TAU * i / 8; n.push([Math.sin(a) * R * .68, by - Math.cos(a) * R * .68 * PITCH, Math.cos(a)]); }
  n.push([0, by, 0]); n.sort((a, b) => a[2] - b[2]);
  const e = h * .0115, t = e * .42, L = h * .042;
  for (const [nx, ny, z] of n) {
    const m = x.createLinearGradient(nx - e, 0, nx + e, 0), v = 1 + .2 * z;
    m.addColorStop(0, grey(96 * v, 30 * glow)); m.addColorStop(.3, grey(168 * v, 40 * glow)); m.addColorStop(.65, grey(70 * v, 60 * glow)); m.addColorStop(1, grey(28 * v, 40 * glow));
    x.fillStyle = m; x.beginPath(); x.moveTo(nx - t, ny); x.quadraticCurveTo(nx - t * 1.2, ny + L * .55, nx - e, ny + L); x.lineTo(nx + e, ny + L); x.quadraticCurveTo(nx + t * 1.2, ny + L * .55, nx + t, ny); x.closePath(); x.fill();
    x.fillStyle = glow > .05 ? `rgba(255,${200 + 40 * Math.min(1, glow) | 0},${150 + 70 * Math.min(1, glow) | 0},${cl(glow, 0, 1)})` : '#0d0e10'; x.beginPath(); x.ellipse(nx, ny + L, e, e * PITCH, 0, 0, TAU); x.fill();
  }
}

// ---------- fire ----------
const puffs = {};
function puff(name, stops) {
  if (puffs[name]) return puffs[name];
  const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); stops.forEach(([o, s]) => g.addColorStop(o, s)); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return (puffs[name] = c);
}
const HOT = [[0, 'rgba(255,255,244,.95)'], [.35, 'rgba(255,226,150,.55)'], [1, 'rgba(255,150,50,0)']];
const MID = [[0, 'rgba(255,176,74,.7)'], [.45, 'rgba(255,104,30,.32)'], [1, 'rgba(210,50,10,0)']];
const LOW = [[0, 'rgba(226,84,30,.5)'], [.5, 'rgba(150,40,20,.2)'], [1, 'rgba(90,20,10,0)']];
const BLUE = [[0, 'rgba(236,246,255,.9)'], [.35, 'rgba(120,186,255,.5)'], [1, 'rgba(70,90,255,0)']];
const VIOLET = [[0, 'rgba(150,160,255,.55)'], [.5, 'rgba(110,80,240,.22)'], [1, 'rgba(70,30,180,0)']];
const TONGUES = { outwarm: [[255, 150, 60], [214, 52, 18]], outcold: [[120, 150, 255], [88, 50, 220]], midwarm: [[255, 214, 130], [255, 112, 34]], midcold: [[170, 214, 255], [80, 110, 255]], corewarm: [[255, 255, 246], [255, 206, 120]], corecold: [[250, 253, 255], [140, 196, 255]] };
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));

// One tongue of flame with soft edges, drawn once per colour and stretched to size: c0 at the nozzle to c1 at the tip.
function tongue(name, c0, c1) {
  if (puffs[name]) return puffs[name];
  const W = 48, H = 128, c = canvas(W, H), x = c.getContext('2d'), im = x.createImageData(W, H);
  for (let j = 0; j < H; j++) { const v = j / H, w = (.2 + .44 * Math.sin(Math.min(1, v * 3) * Math.PI / 2)) * (1 - .72 * v * v), a = (1 - v) ** 1.25 * Math.min(1, v * 18 + .1);
    for (let i = 0; i < W; i++) { const u = Math.abs((i + .5) / W * 2 - 1), q = (j * W + i) * 4, f = Math.exp(-((u / w) ** 2.4) * 1.5) * a * (1 - ss(.8, 1, u)); for (let k = 0; k < 3; k++) im.data[q + k] = lerp(c0[k], c1[k], Math.min(1, v * 1.5 + u * .4)); im.data[q + 3] = f * 255; } }
  x.putImageData(im, 0, 0); return (puffs[name] = c);
}
// thr 0..1, burn 0..1 (afterburner after igniting), heat 0..1 (the streak: orange turns blue-white)
function fire(x, h, thr, p, t, burn, heat, calm, lite) {
  const w = h * VW * 1.2, y0 = h * (NOZ - .012), vac = ss(.1, .42, p), dense = 1 - vac, B = x.globalCompositeOperation;
  const fl = calm ? 1 : 1 + .05 * Math.sin(t * 41) + .04 * Math.sin(t * 67 + 1.7) + .05 * (Math.random() - .5);
  const L = h * (.36 + .72 * thr + .62 * burn) * fl * (1 + .3 * vac), hw = w * (.42 + .2 * thr + .7 * vac + .2 * burn), sway = Math.sin(t * 3.1) * w * .09;
  const out = mix([255, 108, 40], [92, 110, 255], heat), mid = mix([255, 188, 96], [130, 196, 255], heat);
  const lick = (part, half, len, a) => { for (const [k, kind] of [[1 - heat, 'warm'], [heat, 'cold']]) if (k > .02) { x.globalAlpha = cl(a * k, 0, 1); x.save(); x.transform(1, 0, sway / len, 1, 0, y0); x.drawImage(tongue(part + kind, ...TONGUES[part + kind]), -half, 0, half * 2, len); x.restore(); } };
  x.globalCompositeOperation = 'lighter';
  const R = w * (3 + 2.4 * burn), g = x.createRadialGradient(0, y0 + h * .05, 0, 0, y0 + h * .05, R); // light spilling into the air around it
  g.addColorStop(0, `rgba(${mid.map(Math.round)},${.42 * thr + .2 * burn})`); g.addColorStop(.4, `rgba(${out.map(Math.round)},${.12 * thr + .08 * burn})`); g.addColorStop(1, `rgba(${out.map(Math.round)},0)`);
  x.fillStyle = g; x.fillRect(-R, y0 + h * .05 - R, R * 2, R * 2);
  lick('out', hw * 2, L * 1.1, .72 * thr);
  const n = calm ? 8 : lite ? 11 : 26, cool = heat > .5 ? puff('violet', VIOLET) : puff('low', LOW), warm = heat > .5 ? puff('blue', BLUE) : puff('mid', MID), hot = puff('hot', HOT);
  for (let i = 0; i < n; i++) { // rolling fire: blobs torn down the plume, each on its own path
    const u = ((t * (1.7 + .9 * burn) + i / n + Math.sin(i * 12.9) * .05) % 1 + 1) % 1, a = i * 2.399, wob = Math.sin(a + t * 7 + u * 9) * .62 + Math.sin(a * 3 + u * 17) * .3;
    const wide = hw * (.5 + .75 * Math.sin(Math.min(1, u * 1.5 + .12) * Math.PI * .62)) * (1 - .35 * u), s = wide * (.62 + .5 * u + .16 * Math.sin(a * 5));
    const px = wob * wide * .52 * (.35 + u) + sway * u, py = y0 + u * L * .96, im = u < .2 ? hot : u < .58 ? warm : cool;
    x.globalAlpha = cl((1 - u) ** 1.15 * thr * (.62 - .22 * vac) * Math.min(1, u * 9), 0, 1); x.drawImage(im, px - s, py - s * 1.35, s * 2, s * 2.7);
  }
  x.globalAlpha = 1;
  lick('mid', hw * 1.15, L * .72, .8 * thr); lick('core', w * .72, L * (.36 + .1 * burn), thr);
  if (thr > .3) for (let i = 0; i < 5; i++) { // shock diamonds, sharpest in thick air or on the afterburner
    const yy = y0 + L * (.12 + i * .088), r = w * (.2 - i * .022), al = (.7 - i * .12) * Math.max(dense, burn * .8) * thr * (calm ? 1 : .85 + .15 * Math.sin(t * 50 + i));
    x.globalAlpha = cl(al, 0, 1); x.drawImage(hot, sway * i * .08 - r, yy - r * 1.7, r * 2, r * 3.4);
  }
  x.globalAlpha = 1; x.globalCompositeOperation = B;
}
function cone(x, h, k, t) { // the cloud that forms round it near the speed of sound
  const w = h * VW, f = k * (.8 + .2 * Math.sin(t * 23)); x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const y = -h * (.3 - i * .035), r = w * (1.5 + i * .75), g = x.createRadialGradient(0, 0, r * .2, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.72, `rgba(236,244,255,${.3 * f})`); g.addColorStop(1, 'rgba(236,244,255,0)');
    x.save(); x.translate(0, y); x.scale(1, .24); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); x.restore();
  }
  x.globalCompositeOperation = 'source-over';
}

function drawnBody(ctx, h, roll, air, glow, heat) { // the stand-in
  const m = ctx.getTransform(), dpr = cl(Math.hypot(m.a, m.b), 1, 2), k = Math.round(h), D = dpr > 1.5 ? 2 : dpr > 1.2 ? 1.5 : 1;
  if (!hull || hull.h !== k || hull.dpr !== D || hull.named !== fontsOk) hull = build(k, D, fontsOk);
  shade(hull, roll, mix([1.02, 1, .96], [1.02, .84, .68], air), mix([.13, .17, .25], [.36, .4, .5], air), glow, mix([1.5, .72, .3], [.6, .85, 1.6], heat));
  legs(ctx, h, roll, false, glow); fins(ctx, h, roll, false);
  const w = hull.W / hull.dpr; ctx.drawImage(hull.c, -w / 2, -h / 2, w, (hull.H + 2) / hull.dpr);
  engines(ctx, h, roll, glow); legs(ctx, h, roll, true, glow); fins(ctx, h, roll, true);
}

// ---------- the rendered body ----------
const CELL = [128, 640], COLS = 8, FRAMES = 32, ROW = 300, TALL = 541; // as in tools/ascent-rocket.py; ROW = its middle; TALL = px from nose to tail
const sheets = {};
export function loadRocket() {
  for (const k of ['sun', 'sky', 'glow']) {
    if (sheets[k]) continue;
    const im = sheets[k] = new Image(); im.decoding = 'async'; im.onerror = () => { delete sheets[k]; }; im.src = `/media/ascent/rocket-${k}.webp`;
  }
}
const loaded = () => ['sun', 'sky', 'glow'].every(k => sheets[k]?.complete && sheets[k].naturalWidth);
let body = null, light = null;
function mixBody(roll, air, glow, tint, tone) {
  const [W, H] = CELL; if (!body) { body = canvas(W, H).getContext('2d'); light = canvas(W, H).getContext('2d'); }
  const at = ((roll / Math.PI % 1 + 1) % 1) * FRAMES, a = Math.floor(at) % FRAMES, b = (a + 1) % FRAMES, f = at - Math.floor(at);
  const put = (x, k, n, al, op = 'source-over') => { x.globalCompositeOperation = op; x.globalAlpha = al; x.drawImage(sheets[k], n % COLS * W, Math.floor(n / COLS) * H, W, H, 0, 0, W, H); };
  const wash = (x, c) => { x.globalCompositeOperation = 'multiply'; x.globalAlpha = 1; x.fillStyle = `rgb(${c.map(v => cl(v, 0, 255) | 0)})`; x.fillRect(0, 0, W, H); };
  put(body, 'sun', a, 1); put(body, 'sun', b, f);
  wash(body, mix([240, 237, 234], [206, 164, 132], air)); if (air > .01) put(body, 'sky', a, .34 * air, 'lighter'); // a low, warm sun on the pad
  if (air < .99 && tone) { // and what the world outside throws back at it
    put(light, 'sky', a, 1); wash(light, tone); body.globalCompositeOperation = 'lighter'; body.globalAlpha = .2 * (1 - air); body.drawImage(light.canvas, 0, 0);
  }
  if (glow > .01) { // the engines light it from below, in the colour of the flame
    light.globalCompositeOperation = 'source-over'; light.globalAlpha = 1; light.fillStyle = '#000'; light.fillRect(0, 0, W, H); put(light, 'glow', a, 1); put(light, 'glow', b, f); wash(light, tint);
    body.globalCompositeOperation = 'lighter'; for (let g = glow; g > .01; g--) { body.globalAlpha = Math.min(1, g); body.drawImage(light.canvas, 0, 0); }
  }
  put(body, 'glow', a, 1, 'destination-in'); return body.canvas;
}

export function drawVehicle(ctx, x, y, h, thrust, tilt = 0, env = {}) {
  const t = env.t ?? performance.now() / 1000, p = env.p || 0, burn = env.burn || 0, heat = env.heat || 0, roll = env.roll || 0;
  const air = 1 - ss(.08, .24, p), glow = thrust > .02 ? thrust * (.7 + .5 * burn) * (env.calm ? 1 : .92 + .16 * Math.random()) : 0;
  ctx.save(); ctx.translate(x, y); if (tilt) ctx.rotate(tilt);
  if (thrust > .02) fire(ctx, h, thrust, p, t, burn, heat, env.calm, env.lite);
  if (loaded()) {
    const c = mixBody(roll, air, glow * .68, mix([255, 158, 84], [140, 178, 255], heat), env.tone), k = h / TALL;
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(c, -CELL[0] / 2 * k, -ROW * k, CELL[0] * k, CELL[1] * k);
  } else drawnBody(ctx, h, roll, air, glow, heat);
  if (thrust > .02) { const s = h * VW * (.62 + .5 * burn); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = cl(.6 * thrust, 0, 1); ctx.drawImage(puff(heat > .5 ? 'blue' : 'hot', heat > .5 ? BLUE : HOT), -s, h * (NOZ + .012) - s * .5, s * 2, s); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  const cv = ss(.045, .058, p) * (1 - ss(.075, .092, p)) * (thrust > .3 ? 1 : 0); if (cv > .02) cone(ctx, h, cv, t);
  ctx.restore();
}
