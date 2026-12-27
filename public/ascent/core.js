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

// One button in the picker per subject. The ids are the keys his bests are saved under, so they keep their first names.
// now: this term's courses, whose new cards come up first. before: finished courses it builds on, kept fresh.
export const MODES = {
  math100: { label: 'Math', now: ['MATH 101', 'MATH 102'], before: ['MATH 100'] },
  chem103: { label: 'Chem', now: ['CHEM 105'], before: ['CHEM 103'] },
  phys: { label: 'Physics', now: ['EN PH 131'], before: ['PHYS 130'] },
};
export function modeCards(mode, cards) {
  const m = MODES[mode]; if (!m) return [];
  return (cards || []).filter(c => m.now.includes(c.course) || m.before.includes(c.course))
    .map(c => (m.now.includes(c.course) ? { ...c, now: true } : c));
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const CARD_SECONDS = 6; // default limit and the speed-bonus scale used when none is given

// Seconds per card by the last milestone reached (index into MILESTONES): long at the pad, shorter as you climb.
const SECONDS_BY_MS = [15, 12, 10, 9, 8, 7, 7];
export const cardSeconds = ms => SECONDS_BY_MS[clamp(ms | 0, 0, SECONDS_BY_MS.length - 1)];
const STALL_MS = 1400;
const BOX_WEIGHT = { 1: 8, 2: 4, 3: 2, 4: 1 };

// Days a card rests after a right answer, by box. A little under whole days, so an evening game counts the next afternoon.
const REST_DAYS = { 1: 0, 2: .8, 3: 2.8, 4: 9.8 };
export const TOP_BOX = 4;
export const isDue = (box, nowMs) => !!box && box.seen > 0 && nowMs - (box.t || 0) >= (REST_DAYS[box.b] ?? 0) * 864e5;

// due: seen before and rested long enough. solid: in the top box, so right on several different days.
export function deckStats(cards, boxes, nowMs) {
  const out = { total: cards.length, seen: 0, due: 0, solid: 0 };
  for (const c of cards) {
    const x = (boxes || {})[c.id]; if (!x || !x.seen) continue;
    out.seen++; if (isDue(x, nowMs)) out.due++; if (x.b >= TOP_BOX) out.solid++;
  }
  return out;
}
// Cards due over every deck on offer: the count on Today.
export const dueCount = (cards, boxes, nowMs) => Object.keys(MODES).reduce((n, id) => n + deckStats(modeCards(id, cards), boxes, nowMs).due, 0);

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
  if (km < 99.95) return km.toFixed(1) + ' km';
  if (km < 999999.5) return commas(km) + ' km';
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

// Difficulty tier of a card: 1 core, 2 common, 3 niche. Cards without one (new weekly cards) count as 2.
export const tierOf = card => ([1, 2, 3].includes(card.tier) ? card.tier : 2);

// Hardest tier allowed once the rocket has reached milestone index ms.
export const maxTier = ms => (ms >= 3 ? 3 : ms >= 1 ? 2 : 1);

// What the card is asking, split into a short instruction and the thing itself ("Derivative: $\sin x$").
export function promptOf(card) {
  const f = card.front;
  const i = f.indexOf(': ');
  if (i > 0 && i <= 24 && !f.slice(0, i).includes('$')) return { ask: f.slice(0, i), expr: f.slice(i + 2) };
  if (card.set === 'ions') return { ask: 'Formula of', expr: f };
  return { ask: '', expr: f };
}

// Share of picks from each group while it has cards: due for another look, never seen, and resting until a later day.
const SHARE = { due: .62, fresh: .33, rest: .05 };
export function pickNext(cards, boxes, recent, rnd = Math.random, tierCap = 3, nowMs = Date.now()) {
  if (cards.length < 4) return null;
  const info = c => boxes[c.id] || { b: 1, seen: 0 };
  let pool = cards.filter(c => c.id !== recent[0] && (tierOf(c) <= tierCap || isDue(boxes[c.id], nowMs)));
  if (pool.length < 3) pool = cards.filter(c => c.id !== recent[0]); // too few easy cards in this mode: open the whole deck

  // Overdue: missed (box 1, seen before) and 3+ cards shown since; most-stale first.
  let overdue = null, best = -1;
  for (const c of pool) {
    const { b, seen } = info(c);
    const idx = recent.indexOf(c.id);
    if (b === 1 && seen > 0 && idx >= 3 && idx > best) { best = idx; overdue = c; }
  }
  if (overdue) return overdue;

  const groupOf = c => (!info(c).seen ? 'fresh' : isDue(boxes[c.id], nowMs) ? 'due' : 'rest');
  const base = c => (BOX_WEIGHT[info(c).b] ?? 1) * (c.now && !info(c).seen ? 4 : 1);
  const sums = { due: 0, fresh: 0, rest: 0 };
  for (const c of pool) sums[groupOf(c)] += base(c);
  const weights = pool.map(c => base(c) / sums[groupOf(c)] * SHARE[groupOf(c)]);
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rnd() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

// A right answer moves a card up only once it has rested, so repeating it within one evening doesn't make it "solid".
export function grade(boxes, id, ok, nowMs = Date.now()) {
  const cur = boxes[id] || { b: 1, seen: 0 }, seen = cur.seen + 1;
  if (!ok) return { ...boxes, [id]: { b: 1, seen, t: nowMs } };
  if (cur.seen && !isDue(cur, nowMs)) return { ...boxes, [id]: { ...cur, seen } };
  return { ...boxes, [id]: { b: Math.min(TOP_BOX, cur.b + 1), seen, t: nowMs } };
}

export function shuffleOptions(card, rnd = Math.random) {
  const a = [card.answer, ...card.wrong];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
