// Ascent game rules and card scheduling. Pure module: no DOM, no imports.

export const MILESTONES = [
  { p: 0,    km: 0,     n: 'Launch pad' },
  { p: 0.10, km: 12,    n: 'Airliner height',       f: 'About three quarters of the air is below you.' },
  { p: 0.26, km: 100,   n: 'Kármán line',           f: 'The usual line where space begins.' },
  { p: 0.40, km: 408,   n: 'ISS orbit',             f: 'The station laps Earth about every 90 minutes.' },
  { p: 0.60, km: 35786, n: 'Geostationary orbit',   f: 'Satellites here keep pace with Earth\'s spin.' },
  { p: 0.80, km: 384400, n: 'The Moon',             f: 'Radio takes 1.3 seconds to get home from here.' },
  { p: 1.0,  km: 225e6, n: 'Mars',                  f: 'Radio takes about 12.5 minutes on average.' },
];

export const CARD_SECONDS = 6;
const STALL_MS = 1400;
const BOX_WEIGHT = { 1: 8, 2: 4, 3: 2, 4: 1 };

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// Linear from 0 to the first milestone, then log-interpolated between milestones.
export function altKm(p) {
  p = clamp(p, 0, 1);
  for (let i = 1; i < MILESTONES.length; i++) {
    const a = MILESTONES[i - 1], b = MILESTONES[i];
    if (p <= b.p) {
      if (p === b.p) return b.km;
      const t = (p - a.p) / (b.p - a.p);
      if (i === 1) return a.km + t * (b.km - a.km);
      return Math.exp(Math.log(a.km) + t * (Math.log(b.km) - Math.log(a.km)));
    }
  }
  return MILESTONES[MILESTONES.length - 1].km;
}

function commas(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function fmtKm(km) {
  if (km < 100) return km.toFixed(1) + ' km';
  if (km < 1e6) return commas(km) + ' km';
  return (km / 1e6).toFixed(1) + ' million km';
}

export function newRun() {
  return { p: 0, combo: 0, wrongRun: 0, ms: 0, stallUntil: 0, crashed: false };
}

export function answer(run, ok, dtSec, nowMs) {
  if (!ok) {
    const wrongRun = run.wrongRun + 1;
    if (wrongRun >= 2) {
      return {
        run: { ...run, p: MILESTONES[run.ms].p, combo: 0, wrongRun: 0, crashed: true },
        gainKm: 0, crossed: [], crash: true,
      };
    }
    return {
      run: { ...run, combo: 0, wrongRun, stallUntil: nowMs + STALL_MS, crashed: false },
      gainKm: 0, crossed: [], crash: false,
    };
  }
  const sf = clamp(1.6 - dtSec / 4, 0.5, 1.6);
  const gain = 0.032 * sf * (1 + Math.min(run.combo, 10) * 0.08);
  const p = Math.min(1, run.p + gain);
  let ms = run.ms;
  const crossed = [];
  while (ms + 1 < MILESTONES.length && p >= MILESTONES[ms + 1].p) {
    ms++;
    crossed.push(ms);
  }
  return {
    run: { ...run, p, combo: run.combo + 1, wrongRun: 0, ms, crashed: false },
    gainKm: altKm(p) - altKm(run.p),
    crossed, crash: false,
  };
}

export function pickNext(cards, boxes, recent, rnd = Math.random) {
  if (cards.length < 4) return null;
  const info = c => boxes[c.id] || { b: 1, seen: 0 };
  const pool = cards.filter(c => c.id !== recent[0]);

  // Overdue: missed (box 1, seen before) and 3+ cards shown since; most-stale first.
  let overdue = null, best = -1;
  for (const c of pool) {
    const { b, seen } = info(c);
    const idx = recent.indexOf(c.id);
    if (b === 1 && seen > 0 && idx >= 3 && idx > best) { best = idx; overdue = c; }
  }
  if (overdue) return overdue;

  const weights = pool.map(c => BOX_WEIGHT[info(c).b] ?? 1);
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rnd() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function grade(boxes, id, ok) {
  const cur = boxes[id] || { b: 1, seen: 0 };
  return { ...boxes, [id]: { b: ok ? Math.min(4, cur.b + 1) : 1, seen: cur.seen + 1 } };
}

export function shuffleOptions(card, rnd = Math.random) {
  const a = [card.answer, ...card.wrong];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
