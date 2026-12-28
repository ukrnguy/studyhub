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

// ---------- the road past Mars: real places first, then galaxies nobody has named, without end ----------
const LY = 9.4607e12; // km in a light-year
export const LEG = .2; // progress between two worlds from the Moon on
const FAR = [
  { km: 778e6, n: 'Jupiter', f: 'More than 1,300 Earths would fit inside.', kind: 'jupiter' },
  { km: 1.43e9, n: 'Saturn', f: 'The only planet here less dense than water.', kind: 'saturn' },
  { km: 4.5e9, n: 'Neptune', f: 'Winds here blow faster than sound does on Earth.', kind: 'neptune' },
  { km: 4.24 * LY, n: 'Proxima Centauri', f: 'The nearest star to the Sun.', kind: 'star' },
  { km: 1344 * LY, n: 'Orion Nebula', f: 'New stars are forming in this cloud.', kind: 'nebula', seed: 42 },
  { km: 26700 * LY, n: 'Sagittarius A*', f: 'The black hole at the centre of our galaxy, as heavy as 4 million Suns.', kind: 'hole', seed: 1000 },
  { km: 1e5 * LY, n: 'The Milky Way', f: 'Everyone you know is somewhere in this picture.', kind: 'barred', seed: 1154 },
  { km: 2.5e6 * LY, n: 'Andromeda', f: 'The light you see left it 2.5 million years ago.', kind: 'spiral', seed: 1000 },
  { km: 31e6 * LY, n: 'Sombrero Galaxy', f: 'Seen almost from the side, with a dark ring of dust.', kind: 'edge', seed: 1077 },
  { km: 53.5e6 * LY, n: 'Messier 87', f: 'Home of the first black hole ever photographed.', kind: 'elliptical', seed: 1077 },
];
const LAST = MILESTONES.length - 1, KNOWN = LAST + FAR.length;
FAR.forEach((w, i) => { w.p = 1 + (i + 1) * LEG; });
// What an uncharted world can be: share of the draw, and the line it is announced with. The last four are the rare finds.
const WILD = [
  ['spiral', 34, 'A spiral no one has named.'], ['barred', 18, 'A spiral with a bar of stars through its core.'], ['edge', 11, 'A spiral seen from the side.'],
  ['elliptical', 9, 'An old galaxy with no arms left.'], ['irregular', 4, 'A galaxy pulled out of shape.'], ['nebula', 8, 'A cloud where stars are being made.'],
  ['pair', 6, 'Rare find: two galaxies colliding.', 1], ['ring', 4, 'Rare find: a ring, left by a galaxy that flew straight through.', 1],
  ['hole', 3, 'Rare find: a black hole.', 1], ['quasar', 3, 'Rare find: a quasar, brighter than its whole galaxy.', 1],
];
const EDGE = 17; // the uncharted world that sits at the edge of the observable universe
const mixSeed = (a, b) => { let t = Math.imul(a ^ b * 0x9E3779B1, 0x85EBCA6B); t = Math.imul(t ^ t >>> 13, 0xC2B2AE35); return (t ^ t >>> 16) >>> 0; };

// World number i on the way out. The seed is the flight's: every flight meets different uncharted worlds.
export function worldAt(i, seed = 0) {
  if (i <= LAST) return MILESTONES[i];
  if (i <= KNOWN) return FAR[i - LAST - 1];
  const n = i - KNOWN, p = 1 + (i - LAST) * LEG, s = mixSeed(seed, i);
  if (n === EDGE) return { p, km: 46.5e9 * LY, n: 'Cosmic horizon', f: 'Light from beyond here has not had time to reach us.', kind: 'quasar', seed: s };
  const km = (n < EDGE ? 53.5e6 * 1.48 ** n : 46.5e9 * 1.5 ** (n - EDGE)) * LY;
  let r = s / 4294967296 * WILD.reduce((t, w) => t + w[1], 0), w = WILD[0];
  for (const x of WILD) { w = x; r -= x[1]; if (r < 0) break; }
  return { p, km, n: `Uncharted ${n}`, f: w[2], kind: w[0], seed: mixSeed(s, 7), rare: !!w[3], hidden: true };
}
// Index of the last world reached at progress p.
export function worldIndex(p) {
  if (p >= 1) return LAST + Math.floor((p - 1) / LEG + 1e-9);
  let i = 0; while (p >= MILESTONES[i + 1].p) i++; return i;
}

// Linear from 0 to the first world, then log-interpolated between worlds.
export function altKm(p) {
  p = Math.max(0, p);
  const i = worldIndex(p), a = worldAt(i), b = worldAt(i + 1), t = (p - a.p) / (b.p - a.p);
  if (t <= 0) return a.km;
  return i === 0 ? t * b.km : Math.exp(Math.log(a.km) + t * (Math.log(b.km) - Math.log(a.km)));
}

function commas(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
const SCALE = ['', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion'];
export function bigNumber(n) { // [number, scale word]
  if (n < 999999.5) return [n < 99.95 ? n.toFixed(1) : commas(n), ''];
  let k = 1; n /= 1e6; while (n >= 999.95 && k < SCALE.length - 1) { n /= 1e3; k++; }
  return [n < 999.95 ? n.toFixed(1) : commas(n), SCALE[k]];
}
// [number, short unit for the readouts, unit in words]
export function distParts(km) {
  const far = km >= LY / 10, [n, w] = bigNumber(far ? km / LY : km);
  return [n, `${w ? w + ' ' : ''}${far ? 'ly' : 'km'}`.toUpperCase(), `${w ? w + ' ' : ''}${far ? 'light-years' : 'km'}`];
}
export const fmtKm = km => { const [n, , u] = distParts(km); return `${n} ${u}`; };

// ---------- chance ----------
// About three in ten right answers on a card that is due or new set off a surge; what it multiplies is chance too.
// Resting cards never do, so the excitement stays where the learning is.
export const SURGE_ODDS = .3;
const SURGES = [[2, .58], [3, .28], [5, .11], ['warp', .03]];
export function surge(rnd) {
  if (rnd() >= SURGE_ODDS) return 0;
  let r = rnd(); for (const [x, share] of SURGES) { r -= share; if (r < 0) return x; }
  return 2;
}
// The bet, offered at every third world from the Moon on: right goes straight to the next world, wrong back to the one before.
export const offersBet = i => i >= 5 && i % 3 === 2;
export function betResult(run, ok) {
  const i = worldIndex(run.p), to = ok ? i + 1 : Math.max(0, i - 1), p = worldAt(to).p;
  return { run: { ...run, p, ms: to, combo: ok ? run.combo + 1 : 0, wrongRun: 0, crashed: !ok }, gainKm: ok ? altKm(p) - altKm(run.p) : 0, crossed: ok ? [to] : [], crash: !ok };
}

export function newRun() {
  return { p: 0, combo: 0, wrongRun: 0, ms: 0, stallUntil: 0, crashed: false };
}

// ---------- Ignite: say the answer in your head first, then the options flash up ----------
// Seconds of fuel to recall in, by the last world reached. When it runs out the options come up anyway.
const RECALL_BY_MS = [9, 8, 7, 7, 6, 6, 5];
export const recallSeconds = ms => RECALL_BY_MS[clamp(ms | 0, 0, RECALL_BY_MS.length - 1)];
// Seconds to find the answer after igniting: enough to read four options, not to work them out. len is their total visible length.
export const flashSeconds = len => 3 + clamp((len - 24) / 20, 0, 2);
// How hard a right answer pushes. Igniting pays more the sooner it comes; a card never seen has no clock, so one fixed push.
export const thrustFor = (lit, fresh, dtSec, limitSec) => (!lit ? .35 : fresh ? 1.2 : clamp(1.7 - .8 * (dtSec / limitSec), .9, 1.7));
export const TILE_PUSH = 1.3; // a mastered card built from pieces climbs more than one picked from options
export const FALL = .05; // what a wrong answer after igniting costs, never below the last world reached
export const AIRBORNE = .035; // progress just after liftoff: no fall goes under it

// how: { sf } replaces the speed bonus, { fall } is lost on a miss.
export function answer(run, ok, dtSec, nowMs, limitSec = CARD_SECONDS, boost = 1, how = {}) {
  if (!ok) {
    const wrongRun = run.wrongRun + 1;
    if (wrongRun >= 2) {
      return {
        run: { ...run, p: worldAt(run.ms).p, combo: 0, wrongRun: 0, crashed: true },
        gainKm: 0, crossed: [], crash: true,
      };
    }
    return {
      run: { ...run, p: Math.min(run.p, Math.max(worldAt(run.ms).p, AIRBORNE, run.p - (how.fall || 0))), combo: 0, wrongRun, stallUntil: nowMs + STALL_MS, crashed: false },
      gainKm: 0, crossed: [], crash: false,
    };
  }
  const sf = how.sf ?? clamp(1.6 - 1.5 * (dtSec / limitSec), 0.5, 1.6); // bonus is relative to this card's own limit
  const gain = 0.032 * sf * (1 + Math.min(run.combo, 10) * 0.08);
  const p = boost === 'warp' ? worldAt(run.ms + 2).p : run.p + gain * boost;
  const crossed = [], ms = Math.max(run.ms, worldIndex(p));
  for (let i = run.ms + 1; i <= ms; i++) crossed.push(i);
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
// recalled: false when the options were shown first. Picking it out of four is not knowing it, so the card stays where it is.
export function grade(boxes, id, ok, nowMs = Date.now(), recalled = true) {
  const cur = boxes[id] || { b: 1, seen: 0 }, seen = cur.seen + 1;
  if (!ok) return { ...boxes, [id]: { b: 1, seen, t: nowMs } };
  if (!recalled) return { ...boxes, [id]: { ...cur, seen, t: cur.t || nowMs } };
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
