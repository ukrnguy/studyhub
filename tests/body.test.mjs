import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TABS, heroOf, renderTab } from '../public/render.js';
import { bedtimeAlert, brainHours, buildHealthCard, heartOf, nightsOf, pickTips, sleepPlan, spreadOf } from '../scripts/body.mjs';
import { personalInsights } from '../scripts/insights.mjs';
import { pullHealth } from '../scripts/garmin.mjs';

// Invented nights only: this repository is public.
const T0 = Date.parse('2027-01-13T00:00:00-06:00'), today = '2027-01-13', at = (d, h, m = 0) => T0 + d * 86400e3 + (h * 60 + m) * 60e3;
const key = (d) => new Date(T0 + d * 86400e3 + 6 * 3600e3).toISOString().slice(0, 10);
const nights = (n, f = () => ({})) => Array.from({ length: n }, (_, k) => ({ date: key(-k), min: 450, bed: 1410, wake: 480, awake: 15, hr: 50, ...f(k) }));
const p2 = (x) => String(x).padStart(2, '0');
const ev = (d, h, m, title, len = 50) => ({ kind: 'event', title, at: at(d, h, m), end: at(d, h, m) + len * 60e3, time: `${p2(h)}:${p2(m)}–x` });
const days = (...lists) => Array.from({ length: 8 }, (_, d) => ({ key: key(d), label: key(d), items: lists[d] || [] }));
const plan = (x = {}) => sleepPlan({ nights: nights(14), days: days(), exams: [], now: at(0, 12), todayKey: today, ...x });

test('nothing on the calendar: up at the usual time, never later to bed than usual', () => {
  const p = plan(); assert.equal(p.wake, '08:00'); assert.equal(p.bed, '23:30'); assert.equal(p.cause, null);
  assert.equal(plan({ nights: nights(14, () => ({ bed: 60, wake: 600 })) }).bed, '01:00');
});
test('an 08:00 lecture tomorrow means up at 06:45, but not to bed more than an hour early', () => {
  const p = plan({ days: days([], [ev(1, 8, 0, 'ENGL 199 LEC')]) });
  assert.equal(p.wake, '06:45'); assert.equal(p.bed, '22:30'); assert.equal(p.limit, 'clock'); assert.match(p.why[0], /ENGL 199 lecture is at 08:00 tomorrow/);
});
test('an early start later in the week is brought forward half an hour a day', () => {
  const late = nights(14, () => ({ bed: 90, wake: 630 }));
  const p = plan({ nights: late, days: days([], [], [], [], [], [ev(5, 9, 0, 'EN PH 131 LEC')]) });
  assert.equal(p.wake, '09:45'); assert.match(p.why[0], /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/); assert.equal(p.cause.k, 4);
});
test('Garmin\'s sleep need is used when it is for tonight, kept inside 7 to 9 hours', () => {
  const early = days([], [ev(1, 9, 0, 'EN PH 131 LEC')]);
  assert.equal(plan({ days: early, nights: nights(14, (k) => (k ? {} : { need: 510 })) }).need, 510);
  assert.equal(plan({ days: early, nights: nights(14, (k) => (k ? {} : { need: 640 })) }).need, 540);
  assert.equal(plan({ days: early, nights: nights(14, (k) => (k === 1 ? { need: 510 } : {})) }).need, 480);
});
test('a sleep window that makes no sense as an evening is ignored', () => {
  assert.equal(plan({ nights: nights(14, () => ({ winFrom: 700 })) }).window, '');
  assert.equal(plan({ nights: nights(14, () => ({ winFrom: -45 })) }).window, '23:15');
  assert.equal(plan({ nights: nights(14, () => ({ winFrom: 1380 })) }).window, '23:00');
});
test('a final tomorrow: up 90 minutes before it', () => {
  const p = plan({ exams: [{ code: 'MATH 101', date: key(1), start: '08:30' }] }); assert.equal(p.wake, '07:00'); assert.equal(p.final, true);
});
test('past midnight, tonight is still the night ahead', () => {
  const p = plan({ now: at(0, 1), days: days([ev(0, 9, 0, 'EN PH 131 LEC')]) }); assert.equal(p.eve, key(-1)); assert.equal(p.wake, '07:45');
});
test('no nights, or no wake times yet: no bedtime rather than a guess', () => {
  assert.equal(plan({ nights: [] }), null); assert.equal(plan({ nights: [{ date: today, min: 400 }] }), null);
});

test('sharp hours follow the wake-up time', () => {
  const b = brainHours({ nights: nights(14, (k) => (k ? {} : { wake: 420 })), todayKey: today, plan: plan() });
  assert.equal(b.dip, '14:00 to 16:00'); assert.equal(b.best.slice(0, 5), '16:00'); assert.equal(b.measured, true);
  for (let i = 1; i < b.spans.length; i++) assert.ok(b.spans[i].from >= b.spans[i - 1].to - 1);
  assert.equal(brainHours({ nights: nights(1, () => ({ wake: 900 })), todayKey: today }), null);
});
test('heart rate needs ten nights of normal, and two raised nights in a row', () => {
  assert.equal(heartOf(nights(8)), null);
  assert.equal(heartOf(nights(14, (k) => (k < 1 ? { hr: 56 } : {}))).two, false);
  assert.equal(heartOf(nights(14, (k) => (k < 2 ? { hr: 56 } : {}))).two, true);
});
test('one odd night does not count as an irregular week', () => {
  assert.equal(spreadOf(nights(7, (k) => (k === 3 ? { wake: 720 } : {}))), 0);
  assert.equal(spreadOf(nights(7, (k) => ({ wake: 420 + k * 30 }))), 120);
});

test('a suggestion stays for its day, then rests', () => {
  const c = [{ id: 'caffeine', action: 'a', data: 'b' }];
  const one = pickTips(c, {}, today); assert.equal(one.tips.length, 1); assert.ok(one.tips[0].sourceUrl);
  assert.equal(pickTips(c, one.seen, today).tips.length, 1);
  assert.equal(pickTips(c, one.seen, key(1)).tips.length, 0);
  assert.equal(pickTips(c, one.seen, key(6)).tips.length, 1);
  assert.equal(pickTips(['nap', 'regular', 'hard'].map((id) => ({ id })), {}, today).tips.length, 2);
});
test('an ordinary day after a good night brings no suggestion at all', () => {
  const { card } = buildHealthCard({ nights: nights(14), bbPeak: { [today]: 80 }, hrv: { [today]: 'BALANCED' }, activities: [] }, { days: days(), now: at(0, 9), todayKey: today });
  assert.equal(card.tips.length, 0); assert.equal(card.tip, null); assert.equal(card.nights.length, 14); assert.ok(card.tonight && card.hours);
  assert.ok(!JSON.stringify(card).includes('undefined')); const walk = (o) => { for (const v of Object.values(o || {})) { assert.notEqual(v, undefined); if (typeof v === 'object') walk(v); } }; walk(card);
});
test('a short night offers a nap only in a free slot, and hard work in the dip gets a better hour', () => {
  const short = { nights: nights(14, (k) => (k ? {} : { min: 330, wake: 420 })), bbPeak: {}, hrv: {}, activities: [] };
  const go = (items) => buildHealthCard(short, { days: days(items), now: at(0, 9), todayKey: today }).card.tips.map((t) => t.id);
  assert.ok(go([]).includes('nap'));
  assert.ok(!go([ev(0, 10, 30, 'MATH 102 LAB', 230)]).includes('nap'));
  const well = { ...short, nights: nights(14, (k) => (k ? {} : { wake: 420 })) };
  const hard = buildHealthCard(well, { days: days([{ kind: 'block', id: 'x', title: 'MATH 102 lab prep', at: at(0, 14, 30), end: at(0, 15, 30), time: 'x' }]), now: at(0, 9), todayKey: today }).card.tips[0];
  assert.equal(hard.id, 'hard'); assert.match(hard.action, /at 16:00 instead of 14:30/);
});

test('the evening push: only when tonight is different, not two evenings running', () => {
  const p = plan({ days: days([], [ev(1, 8, 0, 'ENGL 199 LEC')]) }), calm = { debt: false };
  assert.ok(bedtimeAlert(p, calm, at(0, 21, 30)));
  assert.equal(bedtimeAlert(p, calm, at(0, 19)), null);
  assert.equal(bedtimeAlert(p, calm, at(0, 21, 30), today), null);
  assert.equal(bedtimeAlert(p, calm, at(0, 21, 30), key(-1)), null);
  assert.equal(bedtimeAlert(plan(), calm, at(0, 22, 30)), null);
  assert.ok(bedtimeAlert(plan(), { debt: true, short: 3, measured: 5 }, at(0, 22, 30)));
});

test('best hours come from his own answers once there are enough', () => {
  const log = {}, quiz = {};
  for (let d = 0; d < 20; d++) { log[key(-d)] = { min: 450, wake: 480, bed: 1410 }; quiz[`a${d}`] = { at: at(-d, 10), ok: d % 2 === 0 }; quiz[`b${d}`] = { at: at(-d, 19), ok: true }; }
  const r = personalInsights(log, [], quiz); assert.match(r.hours, /9 hours or more after waking \(100% right, 20 answers\)/); assert.ok(r.lines.includes(r.hours));
  assert.equal(personalInsights({}, [], quiz).hours, '');
});
test('the log fills in nights the last pull did not have', () => {
  assert.deepEqual(nightsOf({ nights: [{ date: today, min: 400 }] }, { [key(-1)]: { min: 420, wake: 470 }, [today]: { min: 1, score: 80 }, [key(-2)]: { bb: 50 } }, today).map((n) => [n.min, n.score]), [[400, 80], [420, undefined]]);
});
test('a Garmin answer is read into nights without undefined values', async () => {
  const local = (h, m) => Date.UTC(2027, 0, 13, h, m);
  const g = { get: async (path) => (path.includes('sleep-service') ? [{ calendarDate: today, sleepTimeSeconds: 27000, sleepStartTimestampLocal: Date.UTC(2027, 0, 12, 23, 30), sleepEndTimestampLocal: local(7, 30), deepSleepSeconds: 3600, avgHeartRate: 51.4, sleepScores: { overall: { value: 82 } }, nextSleepNeed: { actual: 490 }, sleepAlignment: { optimalSleepWindowStartMins: -30 } }, { calendarDate: '2027-01-12', sleepTimeSeconds: 25000 }]
    : path.includes('dailysummaries') ? { data: [{ calendarDate: today, bodyBattery: { maxValue: 77 } }] } : path.includes('hrv') ? { hrvSummaries: [{ calendarDate: today, status: 'BALANCED', lastNightAvg: 60, baseline: { balancedLow: 50, balancedUpper: 70 } }] } : []) };
  const h = await pullHealth(g, today); const n = h.nights[0];
  assert.deepEqual([n.bed, n.wake, n.deep, n.hr, n.score, n.need, n.winFrom], [1410, 450, 60, 51, 82, 490, -30]); assert.deepEqual(h.hrvMs[today], { ms: 60, lo: 50, hi: 70 });
  assert.ok(!Object.values(h.nights[1]).includes(undefined));
});

test('Body is a tab of its own, and Today keeps one line that opens it', () => {
  assert.deepEqual(Object.keys(TABS), ['home', 'week', 'grades', 'progress', 'body']);
  const shell = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const t of Object.keys(TABS)) assert.ok(shell.includes(`data-tab="${t}"`), t);
  const now = at(0, 21), { card } = buildHealthCard({ nights: nights(14), bbPeak: {}, hrv: {}, activities: [] }, { days: days(), now, todayKey: today });
  const state = { now, controls: {}, data: { health: card, week: { days: days().map((d) => ({ ...d, plannedMin: 0 })) } } };
  assert.match(renderTab('home', state), /data-go="body"><span>Body<\/span><em>Lights out 23:30/); assert.doesNotMatch(renderTab('home', state), /hstats/);
  assert.match(heroOf('body', state), /23:30/); assert.match(renderTab('body', state), /Last 14 nights/);
  assert.doesNotMatch(heroOf('body', { ...state, now: at(1, 9) }), /Lights out/);   // yesterday's card
  assert.match(renderTab('body', { ...state, data: {} }), /No health data yet/);
});
