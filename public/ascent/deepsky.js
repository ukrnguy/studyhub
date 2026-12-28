// Galaxies, nebulae and black holes for Ascent, drawn from a seed: the same seed gives the same picture, any other
// seed a new one. Every pixel is computed, so there is no file to download and no end to the supply.
// build() works in short slices so the flight never stutters; the picture is drawn once it is ready.

export const KINDS = ['spiral', 'barred', 'edge', 'elliptical', 'ring', 'irregular', 'pair', 'quasar', 'hole', 'nebula'];

export function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const N = 64, MASK = N - 1;
function noise2(r) { // smooth value noise on a wrapping lattice
  const g = new Float32Array(N * N); for (let i = 0; i < g.length; i++) g[i] = r();
  const one = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = (yi & MASK) * N, b = (yi + 1 & MASK) * N, c = xi & MASK, d = xi + 1 & MASK;
    return (g[a + c] * (1 - u) + g[a + d] * u) * (1 - v) + (g[b + c] * (1 - u) + g[b + d] * u) * v;
  };
  return (x, y, oct) => { let s = 0, k = .5, n = 0; for (let i = 0; i < oct; i++) { s += one(x, y) * k; n += k; k *= .5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; } return s / n; };
}
const mix = (a, b, t) => a + (b - a) * t;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const { sqrt, exp, log, cos, sin, atan2, abs, hypot, PI, pow } = Math;
const TAU = PI * 2;

// One disc galaxy as a function (x, y) -> adds light to out[0..2]. x, y in galaxy radii.
function discGalaxy(r, o) {
  const f = noise2(r), pa = o.pa, ca = cos(pa), sa = sin(pa), ci = cos(o.inc), sq = 1 / Math.max(ci, .13);
  const tan = Math.tan(o.pitch), tw = r() * TAU, [cr, cg, cb] = o.disc, [br, bg, bb] = o.bulge;
  return (x0, y0, out, gain = 1) => {
    const x = x0 * ca + y0 * sa, yy = y0 * ca - x0 * sa, y = yy * sq, R = hypot(x, y); if (R > 1.25) return;
    const lr = log(sqrt(R * R + .02)), th = atan2(y, x), cx = cos(th - lr / tan), cy = sin(th - lr / tan);
    const w = f(x * 3 + 5, y * 3 + 5, 3) - .5, fine = f(x * 13 + 40, y * 13 + 7, 4), knot = f(x * 38 + 11, y * 38 + 31, 2), grain = .7 + .6 * f(x * 58 + 3, y * 58 + 19, 2);
    const ph = o.arms * (th - lr / tan) + tw + w * 3.2 + (fine - .5) * 1.5;
    let arm = pow(.5 + .5 * cos(ph), o.tight), lane = pow(.5 + .5 * cos(ph + 1.05), o.tight * 1.8);
    let disk = exp(-R * 3.1) * (1 - ss(.72, 1.2, R + w * .3));
    if (o.ring) { const g = (R - .62) / .11; disk = exp(-g * g) * .55 + exp(-R * 9) * .5; arm = .55 + .45 * arm; lane *= .4; }
    let light = disk * (.36 + 2.3 * arm * (.1 + 1.6 * fine * fine + .3 * fine)) * grain * ss(.02, .2, R);
    if (o.bar) { const bx = x * cos(o.barA) + y * sin(o.barA), by = y * cos(o.barA) - x * sin(o.barA); light += .9 * exp(-pow(abs(bx) / .3, 4) - pow(by / .075, 2)); }
    // the bulge is a ball, so it is not squashed as much as the disc
    const b = hypot(x, yy * mix(1, sq, .35)), core = 1.5 * exp(-b / o.core * 1.9) + .9 * exp(-pow(b / (o.core * .35), 2));
    // dust: along the inner edge of the arms, in front of the light; on steep views a dark lane across the near side
    let tau = lane * (.4 + 1.9 * fine) * exp(-R * 1.5) * 2.1 * o.dust;
    if (ci < .42) { const d = (yy - .035) / .03; tau += 3.1 * exp(-d * d) * (.45 + fine) * (1 - ss(.7, 1, abs(x))); }
    const tr = exp(-tau * .62), tg = exp(-tau * .86), tb = exp(-tau * 1.12);
    const hot = ss(.66, .86, knot) * arm * disk * 3.2 * ss(.12, .3, R), blue = arm * ss(.15, .55, R);
    out[0] += gain * ((light * mix(cr, .62, blue * .5) + hot * .95) * tr + core * br * mix(1, tr, .7));
    out[1] += gain * ((light * mix(cg, .78, blue * .5) + hot * .34) * tg + core * bg * mix(1, tg, .7));
    out[2] += gain * ((light * mix(cb, 1.12, blue * .5) + hot * .52) * tb + core * bb * mix(1, tb, .7));
  };
}
const DISCS = [[.72, .8, 1], [.95, .86, .82], [.6, .82, 1.05], [.86, .74, 1], [1, .84, .66]];
const pick = (r, a) => a[Math.floor(r() * a.length)];
const disc = (r, o = {}) => ({ arms: pick(r, [2, 2, 2, 3, 4]), pitch: .24 + r() * .22, tight: 1.5 + r() * 1.6, inc: .15 + r() * 1.0, pa: r() * TAU, dust: .7 + r() * .8, core: .1 + r() * .12, disc: pick(r, DISCS), bulge: [1, .84 + r() * .06, .6 + r() * .14], barA: 0, ...o });

function painter(kind, seed) {
  const r = prng(seed);
  if (kind === 'elliptical' || kind === 'quasar') {
    const pa = r() * TAU, ax = .6 + r() * .35, jet = kind === 'quasar' || r() < .3, f = noise2(r), jc = pick(r, [[.5, .72, 1.2], [.75, .6, 1.2], [.45, 1, 1.1]]);
    const hot = kind === 'quasar' ? 1.5 : 0;
    return (x0, y0, out) => {
      const x = x0 * cos(pa) + y0 * sin(pa), y = y0 * cos(pa) - x0 * sin(pa), b = hypot(x * ax, y / ax * .85);
      const l = 1.7 / (1 + pow(b / (hot ? .05 : .085), 1.9)) * (1 - ss(.4, 1, b)) * (.9 + .2 * f(x * 50, y * 50, 2)), c = exp(-pow(b / .035, 2)) * 1.3;
      out[0] += l * 1.02 + c; out[1] += l * .86 + c * .95; out[2] += l * .64 + c * .85;
      if (jet) { // a narrow beam that breaks into knots
        const s = kind === 'quasar' ? abs(y) : y; if (s > 0 && s < 1.05) {
          const wd = .012 + s * .05, dx = (x + (f(s * 4, y > 0 ? 3 : 9, 2) - .5) * .09 * s) / wd, k = .35 + 1.5 * pow(f(s * 9, 20, 3), 2);
          const j = exp(-dx * dx) * k * (1 - ss(.55, 1.05, s)) * 1.25 + exp(-pow(dx / 3.2, 2)) * .16 * (1 - s) * f(x * 9, y * 9, 3);
          out[0] += j * jc[0]; out[1] += j * jc[1]; out[2] += j * jc[2];
        }
      }
      if (hot) { const h = hypot(x0, y0), sp = exp(-abs(x0) * 7) * exp(-pow(y0 / .009, 2)) + exp(-abs(y0) * 7) * exp(-pow(x0 / .009, 2)), g = hot * (exp(-pow(h / .05, 2)) + .3 * exp(-h * 9)) + sp * .8; out[0] += g * .85; out[1] += g * .93; out[2] += g * 1.1; }
    };
  }
  if (kind === 'pair') {
    const a = discGalaxy(r, disc(r, { inc: .3 + r() * .5, tight: 1.6 })), b = discGalaxy(r, disc(r, { inc: .5 + r() * .5, disc: pick(r, DISCS) })), t = r() * TAU, f = noise2(r);
    const ox = cos(t) * .42, oy = sin(t) * .34, tail = r() < .5 ? 1 : -1;
    return (x, y, out) => {
      a((x + ox * .7) * 1.55, (y + oy * .7) * 1.55, out, .95); b((x - ox) * 2.3, (y - oy) * 2.3, out, .9);
      const u = x * cos(t) + y * sin(t), v = y * cos(t) - x * sin(t), c = v - tail * .5 * (u * u - .12), d = c / (.05 + .05 * abs(u));
      const s = exp(-d * d) * .34 * (1 - ss(.55, .95, abs(u))) * (.3 + 1.2 * f(x * 7, y * 7, 4)); out[0] += s * .72; out[1] += s * .82; out[2] += s * 1.1;
    };
  }
  if (kind === 'irregular') {
    const f = noise2(r), pa = r() * TAU, c = pick(r, DISCS);
    return (x0, y0, out) => {
      const x = x0 * cos(pa) + y0 * sin(pa), y = (y0 * cos(pa) - x0 * sin(pa)) * 1.5, q = f(x * 2.2 + 3, y * 2.2 + 3, 3) - .5, R = hypot(x + q * .8, y + q * .7);
      const d = exp(-R * 3) * (1 - ss(.65, 1.05, R)), n = f(x * 8 + q * 3, y * 8, 5), k = ss(.66, .88, f(x * 30, y * 30, 2)) * .7, dust = exp(-2.6 * ss(.5, .72, f(x * 6 + 30, y * 6 + 8, 4)));
      const l = d * (.3 + 3.4 * n * n) * dust * (.7 + .6 * f(x * 58, y * 58, 2)); out[0] += l * c[0] * 1.2 + k * d * 1.5; out[1] += l * c[1] * 1.25 + k * d * .5; out[2] += l * c[2] * 1.4 + k * d * .85;
    };
  }
  if (kind === 'nebula') {
    const f = noise2(r), P = pick(r, [[[1, .32, .36], [.25, .62, .8]], [[.95, .42, .22], [.2, .7, .72]], [[.5, .35, 1], [1, .4, .55]], [[.25, .55, 1], [.95, .7, .4]]]), hx = (r() - .5) * .3, hy = (r() - .5) * .3;
    return (x, y, out) => {
      const wx = f(x * 1.7 + 4, y * 1.7, 4) - .5, wy = f(x * 1.7, y * 1.7 + 21, 4) - .5, R = hypot(x, y);
      const n = f(x * 2.6 + wx * 3.2, y * 2.6 + wy * 3.2, 6), fil = 1 - abs(2 * f(x * 3.4 + wx * 4 + 9, y * 3.4 + wy * 4, 5) - 1), edge = pow(1 - ss(.12, .98, R + wx * 1.1), 1.35);
      const g = pow(n, 3) * 3.3 * edge, s = pow(fil, 7) * 1.1 * edge, dark = exp(-3.4 * ss(.52, .7, f(x * 2.9 + 50 + wy * 3, y * 2.9 + wx * 3, 5)) * ss(.1, .4, R));
      const h = exp(-hypot(x - hx, y - hy) * 4.2), t = ss(.35, .7, f(x * 1.5 + 70, y * 1.5 + 3, 3) + h * .3), core = h * n * 1.6;
      for (let i = 0; i < 3; i++) out[i] += ((g + s) * mix(P[0][i], P[1][i], t) + core * [1, .88, .95][i]) * dark * .95;
    };
  }
  return discGalaxy(r, kind === 'edge' ? disc(r, { inc: 1.36 + r() * .1, core: .17 + r() * .09, dust: 1.2 })
    : kind === 'ring' ? disc(r, { ring: true, arms: 5, tight: 1, inc: .2 + r() * .7, core: .09 })
    : kind === 'barred' ? disc(r, { bar: true, arms: 2, tight: 2.4, pitch: .22 + r() * .1, inc: .2 + r() * .55, core: .1 }) : disc(r));
}

// A black hole with its glowing disc: the light of the far side is bent up over the shadow, and the side turning towards us is brighter.
function holePainter(seed) {
  const r = prng(seed), f = noise2(r), pa = (r() - .5) * .7, warm = r() < .75, rs = .2, flat = .13 + r() * .06;
  const heat = (t, o, k) => { o[0] += k * (warm ? 1.25 : .55 + t * .5); o[1] += k * (warm ? .42 + t * .55 : .75 + t * .3); o[2] += k * (warm ? .12 + t * .75 : 1.2); };
  return (x0, y0, out) => {
    const x = x0 * cos(pa) + y0 * sin(pa), y = y0 * cos(pa) - x0 * sin(pa), R = hypot(x, y), beam = pow(1 - .55 * x / Math.max(R, .05), 2.2) * .62;
    const inside = R < rs;
    if (!inside) { // photon ring, and the far side of the disc lifted into a halo
      const p = (R - rs * 1.07) / .008; heat(1, out, exp(-p * p) * 1.5 * beam);
      const h = (R - rs) / rs, a = atan2(y, x), up = y < 0 ? 1 : .42;
      if (h > .16 && h < 1.6) heat(1 - h * .6, out, exp(-h * 2.7) * 1.7 * up * beam * (.35 + f(R * 34, a * 1.2 + 8, 4)) * ss(.16, .26, h));
      heat(.2, out, exp(-R * 5) * .09);
    }
    const yy = y / flat, D = hypot(x, yy); // the near side of the disc crosses in front of the shadow
    if (D > rs * 1.55 && D < 1 && (y > -.004 || !inside && y > -.05 && R > rs * 1.2)) {
      const a = atan2(yy, x), g = (D - rs * 1.55) / (1 - rs * 1.55), s = f(D * 30 + 3, a * 1.4 + 20, 4);
      heat(1 - g, out, pow(1 - g, 2.1) * (.25 + 1.35 * s) * 1.7 * beam * ss(0, .04, g) * (y > 0 ? 1 : ss(-.05, 0, y)));
    }
    return inside ? 1 : 0;
  };
}

// Calls done(canvas) when finished. Returns a function that abandons the work.
export function build(kind, seed, size, done, slice = 7) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), im = x.createImageData(size, size), d = im.data, hole = kind === 'hole', paint = hole ? holePainter(seed) : painter(kind, seed), out = [0, 0, 0];
  let row = 0, stop = false, timer = 0;
  const step = () => {
    if (stop) return;
    const t0 = performance.now();
    while (row < size && performance.now() - t0 < slice) {
      const y = (row + .5) / size * 2 - 1;
      for (let i = 0; i < size; i++) {
        const px = (i + .5) / size * 2 - 1, R = hypot(px, y), k = (row * size + i) * 4; if (R >= 1) continue;
        out[0] = out[1] = out[2] = 0; const solid = paint(px, y, out) || 0, v = 1 - ss(.82, 1, R); // nothing touches the edge of the picture
        const r = 1 - exp(-out[0] * v * 1.5), g = 1 - exp(-out[1] * v * 1.5), b = 1 - exp(-out[2] * v * 1.5), a = Math.max(r, g, b, solid);
        if (a < .004) continue;
        d[k] = r / a * 255; d[k + 1] = g / a * 255; d[k + 2] = b / a * 255; d[k + 3] = a * 255;
      }
      row++;
    }
    if (row < size) { timer = setTimeout(step, 0); return; }
    x.putImageData(im, 0, 0);
    if (!hole) stars(x, kind, seed, size);
    done(c);
  };
  timer = setTimeout(step, 0);
  return () => { stop = true; clearTimeout(timer); };
}
function stars(x, kind, seed, S) { // a few bright young clusters, or the stars a nebula lights
  const r = prng(seed ^ 0x9e37), neb = kind === 'nebula', n = neb ? 70 : 34;
  x.globalCompositeOperation = neb ? 'lighter' : 'source-atop';
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = sqrt(r()) * (neb ? .42 : .34) * S, px = S / 2 + cos(a) * d, py = S / 2 + sin(a) * d, big = neb && r() < .12, s = S / 440 * (big ? 5 + r() * 5 : .8 + r() * 1.3);
    const g = x.createRadialGradient(px, py, 0, px, py, s); g.addColorStop(0, `rgba(255,255,255,${neb ? .95 : .5})`); g.addColorStop(.25, `rgba(205,225,255,${neb ? .4 : .25})`); g.addColorStop(1, 'rgba(180,210,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, s, 0, TAU); x.fill();
  }
}
