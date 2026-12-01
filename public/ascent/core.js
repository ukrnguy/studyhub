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

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const CARD_SECONDS = 6; // default limit and the speed-bonus scale used when none is given

// Seconds per card by the last milestone reached (index into MILESTONES): long at the pad, shorter as you climb.
const SECONDS_BY_MS = [15, 12, 10, 9, 8, 7, 7];
export const cardSeconds = ms => SECONDS_BY_MS[clamp(ms | 0, 0, SECONDS_BY_MS.length - 1)];
const STALL_MS = 1400;
const BOX_WEIGHT = { 1: 8, 2: 4, 3: 2, 4: 1 };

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

export function answer(run, ok, dtSec, nowMs, limitSec = CARD_SECONDS) {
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
  const sf = clamp(1.6 - 1.5 * (dtSec / limitSec), 0.5, 1.6); // bonus is relative to this card's own limit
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

// Difficulty tiers by card front (1 core, 2 common, 3 niche). Unlisted cards, such as new weekly ones, count as 2.
const TIER_1 = ['d/dx sin x', 'd/dx cos x', 'd/dx tan x', 'd/dx eˣ', 'd/dx ln x', 'd/dx xⁿ', 'd/dx [f(x)g(x)]', 'd/dx [f(x)/g(x)]', 'd/dx f(g(x))',
  'lim x→0 sin x / x', 'lim x→0 tan x / x', 'ammonium', 'hydroxide', 'nitrate', 'sulfate', 'phosphate', 'carbonate', 'acetate'];
const TIER_3 = ['d/dx sin²x', 'd/dx cos(x²)', 'd/dx arcsec x', 'd/dx arcsin(3x)', 'd/dx arctan(2x)', 'd/dx e^(x²)', 'd/dx ln(cos x)', 'd/dx ln(x²+1)',
  'd/dx [x sin x]', 'd/dx [sin x / x]', 'd/dx [x² eˣ]', 'lim x→0 (1 − cos x)/x', 'lim x→0 (1 − cos x)/x²', 'lim n→∞ (1 + 1/n)ⁿ', 'lim x→∞ (1 + 2/x)ˣ',
  'lim x→0 (2ˣ − 1)/x', 'lim x→0 (1+x)^(1/x)', 'dichromate', 'chlorite', 'hypochlorite', 'peroxide', 'thiosulfate', 'oxalate', 'hydrogen phosphate', 'dihydrogen phosphate'];
const TIER = new Map([...TIER_1.map(f => [f, 1]), ...TIER_3.map(f => [f, 3])]);
export const tierOf = card => TIER.get(card.front) ?? 2;

// Hardest tier allowed once the rocket has reached milestone index ms.
export const maxTier = ms => (ms >= 3 ? 3 : ms >= 1 ? 2 : 1);

// What the card is asking, split into a short instruction and the thing itself.
export function promptOf(card) {
  const f = card.front;
  if (f.startsWith('d/dx ')) return { ask: 'Derivative of', expr: f.slice(5) };
  if (f.startsWith('lim ')) return { ask: 'Limit', expr: f.slice(4) };
  if (card.set === 'ions') return { ask: 'Formula of', expr: f };
  return { ask: '', expr: f };
}

export function pickNext(cards, boxes, recent, rnd = Math.random, tierCap = 3) {
  if (cards.length < 4) return null;
  const info = c => boxes[c.id] || { b: 1, seen: 0 };
  let pool = cards.filter(c => c.id !== recent[0] && tierOf(c) <= tierCap);
  if (pool.length < 3) pool = cards.filter(c => c.id !== recent[0]); // too few easy cards in this mode: open the whole deck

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
