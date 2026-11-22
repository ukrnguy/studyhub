// Rewards: supply drops, the collection, the monthly mission, the week premiere and the mastery map.
// Everything is earned from finished work, never from time alone. All state lives in controls/state
// (dropLog), so it is the same on every device.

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
    if (ok) ev.push({ at: e.s + Math.min(e.m, 240) * 60e3, why: `${e.m} min on ${e.t || 'a block'}` });
  }
  const qs = Object.values(c.quiz || {}).filter((q) => q && q.at >= REWARDS_START).sort((a, b) => a.at - b.at);
  for (let i = 0; i < qs.length;) {
    let j = i; while (j + 1 < qs.length && qs[j + 1].at - qs[j].at < 4 * 60e3) j += 1;
    const run = qs.slice(i, j + 1);
    if (run.length >= 2 && run.every((q) => q.ok)) ev.push({ at: run[run.length - 1].at, why: `a clean warm-up (${run.length} of ${run.length})` });
    i = j + 1;
  }
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake && s.unaided && s.min >= 30 && s.at >= REWARDS_START) ev.push({ at: s.at, why: `an unaided Claude session on ${s.topic}` });
  ev.sort((a, b) => a.at - b.at);
  const per = {}, out = [];
  for (const e of ev) { const k = key(e.at); per[k] = (per[k] || 0) + 1; if (per[k] <= DROP_CAP) out.push(e); }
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
  const opened = log.filter((d) => ['clip', 'shard', 'still', 'fact', 'intel'].includes(d.k) && !d.crafted).length;
  return { owned, shards, target, locked, earned, opened, pending: Math.max(0, earned.length - opened), today: earned.filter((e) => key(e.at) === key(state.now || Date.now())).length };
}

// What a drop holds, rarest first: a new clip about 5%, a field report (a real number about his own study) about 13%,
// a shard about 22% (three complete a clip), the rest a still from the coming stage or a fact from footage he owns.
// The tier sets the colour of the light inside the box; the app never says which colour is which.
// Two glows only: one for a new clip, one for everything else. The app never says which is which.
export const TIERS = { common: '#7fd0ff', shard: '#7fd0ff', intel: '#7fd0ff', clip: '#ffae1f' };
export function rollDrop(state, clips, record, rand = Math.random, intel = () => null) {
  const col = collection(state, clips, record), r = rand();
  if (r < 0.05 && col.locked.length) { const x = col.locked[Math.floor(rand() * col.locked.length)]; return { tier: 'clip', got: [{ k: 'clip', id: x.id }] }; }
  if (r < 0.18) { const f = intel(); if (f) return { tier: 'intel', got: [{ k: 'intel', big: f.big, t: f.t, s: f.s }] }; }
  if (r < 0.40 && col.target) {
    const got = [{ k: 'shard', id: col.target, n: col.shards + 1 }];
    if (col.shards + 1 >= 3) got.push({ k: 'craft', id: col.target }, { k: 'clip', id: col.target, crafted: 1 });
    return { tier: col.shards + 1 >= 3 ? 'clip' : 'shard', got };
  }
  const own = clips.filter((x) => col.owned.has(x.id) && x.fact);
  if (!own.length) { const f = intel(); if (f) return { tier: 'common', got: [{ k: 'intel', big: f.big, t: f.t, s: f.s }] }; return { tier: 'common', got: [{ k: 'still' }] }; }
  return { tier: 'common', got: [{ k: 'fact', id: own[Math.floor(rand() * own.length)].id }] };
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
  for (const q of Object.values(c.quiz || {})) if (q && q.k === m.id) { const k = key(q.at); byDay[k] = byDay[k] === undefined ? q.ok : byDay[k] && q.ok; }
  for (const [k, ok] of Object.entries(byDay)) if (ok) days.add(k);
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake && s.unaided && s.key === m.id) days.add(key(s.at));
  return days.size >= 2 ? 'gold' : days.size === 1 ? 'silver' : 'bronze';
}
