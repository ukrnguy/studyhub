// Cold Start: a short closed-book set on Thursdays, after the CHEM lecture. It shows what he can do without notes, and it takes
// the place of the longer review blocks. Calm on purpose: one problem at a time, a line instead of a countdown, marks at the end.
// Pure functions, used by the app and the sync job. The plan is in the doc "Expert review: how StudyHub can raise your grades".
import { WHY } from './review.js';
import { scoreOf } from './finals/core.js';

export const COLD = { code: 'CHEM 105', from: '2027-01-14', full: 25, short: 6, check: 3 };
const DAY = 86400e3, MAX = 4, BACK_AFTER = 5, FINALS = 21;   // problems in a set; days before a miss returns; days before a final that it stops
const keyOf = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);   // Edmonton day, UTC-6
const addDays = (key, n) => new Date(Date.parse(key) + n * DAY).toISOString().slice(0, 10);
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const coldId = (key) => `cs-${key}`;
export const checkMin = (min) => (min >= COLD.full ? COLD.check : 1);
// hub/cold arrives as one JSON text, and the set in progress is saved as one, so a reload or another device picks it up.
const parse = (json, or) => { try { return JSON.parse(json) || or; } catch { return or; } };
export const coldHubOf = (state) => parse((((state || {}).data || {}).cold || {}).json || 'null', { id: '', set: [] });
export const coldRunOf = (state) => parse((((state || {}).controls || {}).cs || {}).run || 'null', null);
export const isOff = (controls) => !!((controls || {}).cs || {}).off;

// ---------- which weeks ----------
// The Cold Start that is open now (its Thursday to Sunday) and the next one, if it is within a week. Never older ones: a missed
// one is gone. lectures: [{ key, end }] of the course. weeks: the ids offered so far. done: { id: time }.
export function coldWeek({ now, lectures = [], done = {}, mids = [], exams = [], weeks = [] }) {
  const today = keyOf(now), out = [];
  for (const l of lectures) {
    const { key } = l, id = coldId(key);
    if (new Date(`${key}T12:00:00Z`).getUTCDay() !== 4 || key < COLD.from || done[id] > 0) continue;
    if (gap(today, key) > 7 || gap(key, today) > 3 || out.some((w) => w.id === id)) continue;
    // A midterm within the week has its own timed rehearsal; close to finals the exam plan takes over.
    if (mids.some((m) => gap(key, m.date) >= 0 && gap(key, m.date) <= 7) || exams.some((e) => gap(key, e.date) >= 0 && gap(key, e.date) <= FINALS)) continue;
    const last = weeks.filter((w) => w < id).sort().slice(-2);
    out.push({ id, key, from: l.end, short: last.length === 2 && last.every((w) => !(done[w] > 0)) });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

// ---------- what is in a set ----------
// A problem: { id, k (winter topic or ''), topic, group, easy, min, marks, q, given, a, num, scheme, alt: { q, given, a, num, scheme } | null }.
// log: { sessionId: { at, items: [{ p, s, m, back }] } }, one entry per finished set.
export function pickCold({ key, winter = [], drills = [], log = {} }) {
  const all = [...winter, ...drills], tries = {}, room = COLD.full - COLD.check;
  for (const l of Object.values(log || {})) for (const i of (l && l.items) || []) (tries[i.p] ||= []).push({ ...i, at: l.at });
  const fresh = all.filter((p) => !tries[p.id]);
  // Missed once, some days ago, not returned yet: the same problem with new numbers.
  const back = all.filter((p) => p.alt && (tries[p.id] || []).length === 1 && tries[p.id][0].s < tries[p.id][0].m && !tries[p.id][0].back && gap(keyOf(tries[p.id][0].at), key) >= BACK_AFTER)
    .map((p) => ({ ...p, ...p.alt, back: 1 }));
  const set = [], left = () => room - set.reduce((n, p) => n + p.min, 0), add = (p) => { if (p && set.length < MAX && p.min <= left() && !set.some((x) => x.id === p.id)) set.push(p); };
  // First one he can probably do, and short enough for the six-minute version.
  const first = fresh.filter((p) => p.min <= COLD.short);
  add(first.find((p) => p.easy) || first[0] || back.find((p) => p.min <= COLD.short) || fresh[0] || back[0]);
  for (const p of back.slice(0, 2)) add(p);
  // Then other topics, winter ones first, each from a different part of the course while there are any. Easy ones are kept for openings.
  for (const same of [false, true]) for (const p of fresh) if (!p.easy && (same || !set.some((x) => x.group === p.group))) add(p);
  return set.map(({ alt, ...p }) => ({ ...p, ...(alt && !p.back ? { again: 1 } : {}) }));   // again: a miss has a second version waiting
}
export const setFor = (set, min) => (min >= COLD.full ? set : set.slice(0, 1));

// ---------- the run ----------
// run: { id, start, min, check, set, typed: { problemId: text }, seen (problems opened), stop }
export function coldPhase(run, now) {
  const end = run.start + run.min * 60e3, chk = end - run.check * 60e3, pct = Math.max(0, Math.min(100, ((Math.min(now, end) - run.start) / (end - run.start)) * 100));
  if (run.stop || now >= end) return { p: 'mark', stop: Math.min(run.stop || end, end), end, pct };
  return { p: now >= chk ? 'check' : 'work', stop: 0, end, pct };
}
// Every number in a typed or stored answer: 1.2e5, 1.2×10^5, 1.2\times10^{5}, 1,500, −3.
export function numbersIn(text) {
  const t = String(text || '').replace(/[−–](?=\d)/g, '-').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s*(?:\\times|[×x*])\s*10\s*\^?\s*\{?\s*([-+]?\d+)\s*\}?/g, 'e$1').replace(/\\[a-zA-Z]+/g, ' ');
  return [...t.matchAll(/(?<![\w.])-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)].map((m) => Number(m[0]));
}
// True when every number the answer needs is in what he typed, within 2%. An answer without numbers is his to mark.
export function answersMatch(typed, num) {
  const got = numbersIn(typed);
  return !!(num && num.length) && num.every((n) => got.some((g) => Math.abs(g - n) <= Math.abs(n) * 0.02 + 1e-12));
}
// The problems that count: everything he opened. Opened and left empty is a miss that comes back; never reached is let go,
// and so is one he had only just opened when he stopped early.
export function countedOf(run) {
  const open = run.set.slice(0, run.seen || 0), last = open[open.length - 1], early = run.stop && run.stop < run.start + run.min * 60e3 && !run.checked;
  return last && early && !(run.typed || {})[last.id] ? open.slice(0, -1) : open;
}
// marks: { ticks: { problemId: [bool] }, why: { problemId: reason } }. items is the first try, kept for good; quiz feeds the reviews.
export function markCold(run, marks, at) {
  const items = [], quiz = {};
  for (const p of countedOf(run)) {
    const s = scoreOf(p, (marks.ticks || {})[p.id] || []), ok = s >= p.marks, w = !ok && WHY[(marks.why || {})[p.id]] ? marks.why[p.id] : '', a = String((run.typed || {})[p.id] || '').slice(0, 200);
    items.push({ p: p.id, t: p.topic, s, m: p.marks, a, ...(w ? { w } : {}), ...(p.back ? { back: 1 } : {}) });
    if (p.k) quiz[`${p.id}~${keyOf(run.start)}c`] = { at, ok, k: p.k, s: 'cold', ...(ok ? {} : { q: String(p.q).slice(0, 90) }), ...(w ? { w } : {}) };
  }
  const sum = (f) => items.reduce((n, i) => n + i[f], 0);
  return { items, quiz, score: sum('s'), total: sum('m'), used: Math.max(1, Math.round((run.stop - run.start) / 60e3)) };
}
const CAUSE = { slip: 'a slip', forgot: 'something forgotten', idea: 'an idea that isn\'t clear yet', method: 'picking the wrong method' };
const WORDS = ['', 'One', 'Two', 'Three', 'Four'];
// One plain sentence: the marks, what they mean, and a shared cause if there is one. Never compared with another day.
export function sentence(items) {
  const s = items.reduce((n, i) => n + i.s, 0), m = items.reduce((n, i) => n + i.m, 0), by = {};
  for (const i of items) if (i.s < i.m && i.w) by[i.w] = (by[i.w] || 0) + 1;
  const [w, n] = Object.entries(by).sort((a, b) => b[1] - a[1])[0] || [];
  const lead = s === m ? 'All of it held with your notes closed.' : 'Found today, not in the midterm.';
  return [`${s} of ${m}.`, lead, n > 1 ? `${WORDS[n]} of the misses have the same cause: ${CAUSE[w]}.` : ''].filter(Boolean).join(' ');
}
