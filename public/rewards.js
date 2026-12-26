// Rewards: supply drops, the collection, the monthly mission, the week premiere and the mastery map.
// Everything is earned from finished work, never from time alone. All state lives in controls/state
// (dropLog), so it is the same on every device.

import { packStats, examEnd } from './finals/core.js';

const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
export const REWARDS_START = Date.UTC(2026, 10, 13, 21, 0); // Nov 13, 15:00 Edmonton
export const DROP_CAP = 3; // drops a day
const RULE2 = Date.UTC(2026, 10, 22, 6, 0); // Nov 22, 00:00 Edmonton

// The month's mission: four real stages of one mission, each played full screen when reached.
export const MISSIONS = {
  '2026-11': {
    name: 'Artemis II', place: 'Kennedy Space Center to the Moon', credit: 'NASA, public domain',
    stages: [
      { n: 'Stacked', s: 'The rocket stands complete in the Vehicle Assembly Building.', clip: 'm-stack' },
      { n: 'Rollout', s: 'The crawler carries it 4.2 miles to Pad 39B.', clip: 'm-rollout' },
      { n: 'Launch', s: 'April 1, 2026, 6:35 pm. Four people leave for the Moon.', clip: 'm-launch' },
      { n: 'Around the Moon', s: 'Orion swings behind the Moon and turns for home.', clip: 'm-moon' },
    ],
  },
};
export const missionOf = (now) => {
  const m = key(now).slice(0, 7);
  return MISSIONS[m] || MISSIONS[Object.keys(MISSIONS).sort().filter((k) => k <= m).pop() || '2026-11'];
};

// Earning events, oldest first, at most DROP_CAP a day.
// A timed block finished with at least 30 min and at least 75% of its plan; a warm-up with every answer right
// (2 or more questions); a Claude session done unaided that lasted 30 min or more.
export function earnings(state) {
  const c = state.controls || {}, ev = [];
  // From Nov 22: finishing early because the work is done still counts (25+ min and half the plan), and a long
  // session (45+ min) counts even if stopped. Before that, the old rule (30+ min and 75% of the plan, finished).
  for (const e of (c.focusLog || [])) {
    if (!e || e.s < REWARDS_START) continue;
    const ok = e.s >= RULE2 ? (e.f && e.m >= 25 && e.m >= 0.5 * (e.p || 25)) || e.m >= 45 : e.f && e.m >= 30 && e.m >= 0.75 * (e.p || 25);
    if (ok) ev.push({ key: `f${e.s}`, at: e.s + Math.min(e.m, 240) * 60e3, why: `${e.m} min on ${e.t || 'a block'}` });
  }
  const qs = Object.values(c.quiz || {}).filter((q) => q && q.at >= REWARDS_START && q.s !== 'ex').sort((a, b) => a.at - b.at);
  for (let i = 0; i < qs.length;) {
    let j = i; while (j + 1 < qs.length && (qs[j + 1].at - qs[j].at < 4 * 60e3 || (qs[j].r && qs[j].r === qs[j + 1].r))) j += 1;   // r: one review, paper time included
    const run = qs.slice(i, j + 1);
    if (run.length >= 2 && run.every((q) => q.ok)) ev.push({ key: `q${run[run.length - 1].at}`, at: run[run.length - 1].at, why: `a clean warm-up (${run.length} of ${run.length})` });
    i = j + 1;
  }
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake && s.unaided && s.min >= 30 && s.at >= REWARDS_START) ev.push({ key: `s${s.at}`, at: s.at, why: `an unaided Claude session on ${s.topic}` });
  ev.push(...finalsEarnings(state));
  ev.sort((a, b) => a.at - b.at);
  // Finishing drops (a whole mock secured, a timed run, an exam) come on top of the daily cap.
  const per = {}, out = [];
  for (const e of ev) { if (e.bonus) { out.push(e); continue; } const k = key(e.at); per[k] = (per[k] || 0) + 1; if (per[k] <= DROP_CAP) out.push(e); }
  return out;
}

// Finals Mode: its time is saved in short pieces (idle time left out), so it is added up per day: every full hour is a drop.
// A mock with every mark secured, a timed run filed and an exam sat each bring a drop outside the cap; the mock and the exam
// hold a guaranteed clip from the top tier. Only work from FINALS_START on counts.
export const FINALS_START = Date.UTC(2026, 11, 13, 6, 0); // Dec 13, 00:00 Edmonton
export function finalsEarnings(state, start = FINALS_START) {
  const c = state.controls || {}, out = [], byDay = {};
  for (const e of (c.focusLog || [])) {
    if (!e || e.t !== 'Finals Mode' || e.bf || !(e.s >= start) || !(e.m > 0)) continue;
    (byDay[key(e.s)] = byDay[key(e.s)] || []).push(e);
  }
  for (const [day, list] of Object.entries(byDay)) {
    list.sort((a, b) => a.s - b.s);
    let total = 0, n = 0;
    for (const e of list) {
      total += e.m;
      while (total >= (n + 1) * 60) { n += 1; out.push({ key: `fh${day}-${n}`, at: e.s + e.m * 60e3, why: `${n} h of Finals work today` }); }
    }
  }
  const fm = c.fm || {}, packs = ((state.data || {}).finals || {}).packs || [];
  for (const p of packs) {
    const recs = (fm.q || {})[p.id] || {};
    if (!p.questions || !p.questions.length || !packStats(p, recs).allSecured) continue;
    const at = Math.max(...p.questions.map((q) => (recs[q.id] || {}).at || 0));
    if (at >= start) out.push({ key: `fm${p.id}`, at, bonus: 1, prize: 'legend', why: `every mark on ${p.label || p.title || p.id} secured` });
  }
  for (const r of (fm.runs || [])) if (r && r.at >= start) out.push({ key: `fr${r.at}`, at: r.at, bonus: 1, why: 'a timed run filed' });
  const seen = new Set(), now = state.now || Date.now();
  for (const f of [...(((state.data || {}).finals || {}).exams || []), ...((((state.data || {}).week || {}).finals) || [])]) {
    if (!f || !f.code || !f.date || seen.has(f.code)) continue; seen.add(f.code);
    const end = examEnd(f);
    if (end >= start && end <= now && packs.some((p) => p.course === f.code)) out.push({ key: `fx${f.code}`, at: end, bonus: 1, prize: 'legend', why: `${f.code} written` });
  }
  return out;
}

// The collection: base clips are owned from the start; locked ones come from drops, shards and missions.
// Shards belong to one locked clip, the one being assembled: three of its shards complete it.
export function collection(state, clips, record = 0) {
  const c = state.controls || {}, log = Array.isArray(c.dropLog) ? c.dropLog : [];
  const owned = new Set(clips.filter((x) => !x.aurora && !x.unlock && !x.stage).map((x) => x.id));
  if (record >= 3 && clips.some((x) => x.id === 'crew12')) owned.add('crew12'); // the one clip already earned under the old 3-day streak rule
  let shards = 0;
  for (const d of log) { if (d.k === 'clip' && d.id) owned.add(d.id); if (d.k === 'shard') shards += 1; if (d.k === 'craft') shards -= 3; if (d.k === 'stage' && d.id) owned.add(d.id); }
  shards = Math.max(0, shards);
  const locked = clips.filter((x) => (x.unlock || x.stage) && !owned.has(x.id));   // the old mission's build clips are drop rewards now
  // The clip the shards build: the last shard's own clip if still locked, else a fixed pick from the locked ones.
  const lastShard = [...log].reverse().find((d) => d.k === 'shard' && d.id && locked.some((x) => x.id === d.id));
  const firstAt = (log.find((d) => d.k === 'shard') || {}).at || 0;
  const target = locked.length ? (lastShard ? lastShard.id : locked[Math.floor(firstAt / 1000) % locked.length].id) : null;
  const earned = earnings(state);
  const openedList = log.filter((d) => ['clip', 'shard', 'still', 'fact', 'intel'].includes(d.k) && !d.crafted), opened = openedList.length;
  // Drops opened since keys were saved name their event; older ones used up the earliest events in order.
  const used = new Set(openedList.map((d) => d.ev).filter(Boolean)), legacy = openedList.filter((d) => !d.ev).length;
  const queue = earned.filter((e) => !used.has(e.key)).slice(legacy);
  return { owned, shards, target, locked, earned, opened, queue, next: queue[0] || null, pending: queue.length, today: earned.filter((e) => key(e.at) === key(state.now || Date.now())).length };
}

// Clip tiers, by how cinematic the footage is. A clip drop rolls the tier first, then a clip of that tier that is still locked.
export const CLIP_TIERS = {
  legend: { n: 'Legendary Cut', w: 0.02, rank: 3, c: '#ff5470' },
  feature: { n: 'Feature', w: 0.10, rank: 2, c: '#b98cff' },
  scene: { n: 'Scene', w: 0.28, rank: 1, c: '#ffae1f' },
  reel: { n: 'Reel', w: 0.60, rank: 0, c: '#ffae1f' },
};
export const tierOf = (x) => (x && CLIP_TIERS[x.tier] ? x.tier : 'reel');
export const PITY = 10; // clip drops in a row with nothing above Scene: the next is Feature or better
export function pickLocked(locked, log = [], rand = Math.random, prize = null) {
  if (!locked.length) return null;
  const clipsGot = log.filter((d) => d.k === 'clip' && d.t);
  let dry = 0; for (let i = clipsGot.length - 1; i >= 0 && CLIP_TIERS[clipsGot[i].t].rank < 2; i--) dry += 1;
  const floor = prize === 'legend' ? 3 : dry >= PITY - 1 ? 2 : 0;
  // Tiers that still have locked clips, at or above the floor. If the floor is out of clips, the best tier left.
  let tiers = Object.keys(CLIP_TIERS).filter((t) => CLIP_TIERS[t].rank >= floor && locked.some((x) => tierOf(x) === t));
  if (!tiers.length) { const best = Math.max(...locked.map((x) => CLIP_TIERS[tierOf(x)].rank)); tiers = Object.keys(CLIP_TIERS).filter((t) => CLIP_TIERS[t].rank === best); }
  let t = tiers[0];
  if (prize === 'legend' || tiers.length === 1) t = tiers.sort((a, b) => CLIP_TIERS[b].rank - CLIP_TIERS[a].rank)[0];
  else { const sum = tiers.reduce((n, k) => n + CLIP_TIERS[k].w, 0); let r = rand() * sum; for (const k of tiers) { r -= CLIP_TIERS[k].w; if (r <= 0) { t = k; break; } } }
  const list = locked.filter((x) => tierOf(x) === t);
  return list[Math.floor(rand() * list.length)] || list[0];
}

// What a drop holds, rarest first: a new clip about 5%, a field report (a real number about his own study) about 13%,
// a shard about 22% (three complete a clip), the rest a still from the coming stage or a fact from footage he owns.
// A finishing drop with a prize (a whole mock secured, an exam) always holds a clip from the top tier left.
// The light inside the box: blue for everything else, amber for a clip, violet for a Feature, red for a Legendary Cut.
export const TIERS = { common: '#7fd0ff', shard: '#7fd0ff', intel: '#7fd0ff', clip: '#ffae1f' };
export function rollDrop(state, clips, record, rand = Math.random, intel = () => null) {
  const col = collection(state, clips, record), log = (state.controls || {}).dropLog || [], ev = col.next ? col.next.key : undefined;
  const tag = (r) => { if (ev && r.got[0]) r.got[0].ev = ev; return r; };
  const clipOf = (x) => tag({ tier: 'clip', color: CLIP_TIERS[tierOf(x)].c, clipTier: tierOf(x), got: [{ k: 'clip', id: x.id, t: tierOf(x) }] });
  if (col.next && col.next.prize && col.locked.length) return clipOf(pickLocked(col.locked, log, rand, col.next.prize));
  const r = rand();
  if (r < 0.05 && col.locked.length) return clipOf(pickLocked(col.locked, log, rand));
  if (r < 0.18) { const f = intel(); if (f) return tag({ tier: 'intel', got: [{ k: 'intel', big: f.big, t: f.t, s: f.s }] }); }
  if (r < 0.40 && col.target) {
    const x = clips.find((y) => y.id === col.target), t = tierOf(x);
    const got = [{ k: 'shard', id: col.target, n: col.shards + 1 }];
    if (col.shards + 1 >= 3) got.push({ k: 'craft', id: col.target }, { k: 'clip', id: col.target, crafted: 1, t });
    return tag({ tier: col.shards + 1 >= 3 ? 'clip' : 'shard', color: col.shards + 1 >= 3 ? CLIP_TIERS[t].c : undefined, clipTier: col.shards + 1 >= 3 ? t : undefined, got });
  }
  const own = clips.filter((x) => col.owned.has(x.id) && x.fact);
  if (!own.length) { const f = intel(); if (f) return tag({ tier: 'common', got: [{ k: 'intel', big: f.big, t: f.t, s: f.s }] }); return tag({ tier: 'common', got: [{ k: 'still' }] }); }
  return tag({ tier: 'common', got: [{ k: 'fact', id: own[Math.floor(rand() * own.length)].id }] });
}

// Week premiere: 5 of the last 7 days counted (a finished block, a logged session or a rest day).
export function premiere(fs) {
  const n = fs.days.filter((d) => d.done || d.rest).length;
  return { n, ok: n >= 5 };
}

// Mastery: grey never reviewed, red open error, bronze reviewed, silver with one clean check, gold with two
// (a clean warm-up day on that topic, or an unaided Claude session).
export function mastery(state, m) {
  if (m.state === 'error') return 'red';
  if (m.state === 'never') return 'grey';
  if (m.state === 'helped') return 'help'; // worked on with Claude's help, not yet done alone
  const c = state.controls || {}, days = new Set();
  const byDay = {};
  for (const q of Object.values(c.quiz || {})) if (q && q.k === m.id && q.s !== 'ex') { const k = key(q.at); byDay[k] = byDay[k] === undefined ? q.ok : byDay[k] && q.ok; }
  for (const [k, ok] of Object.entries(byDay)) if (ok) days.add(k);
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake && s.unaided && s.key === m.id) days.add(key(s.at));
  return days.size >= 2 ? 'gold' : days.size === 1 ? 'silver' : 'bronze';
}
