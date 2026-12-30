// A day in order, not by the clock: study work as an amount and a sequence, started whenever he likes. Classes, labs, meals
// and exams keep their times. Pure functions over the plan's day items, shared by the app and the sync.
//   need  the day the work has to be finished for (YYYY-MM-DD), set by the planner
//   from  the earliest moment it makes sense (a lecture check: two hours after that lecture)
import { dayAhead, isWork, minsOf } from './day.js';
import { DAY, midnight } from './clock.js';

const keyOf = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const baseId = (id) => String(id || '').split('~')[0];
// He can go back to the old view with set times (More > Study plan). In order is the default.
export const inOrder = (controls) => ((controls || {}).dayMode || 'order') !== 'clock';

// Lower goes first. A reason he can check, never the hour: what has to be finished soonest, then what he added himself,
// today's lectures (their checks run out), later deadlines, and last the reviews that can move a day.
// Cold Start waits for anything due within two days (hurry), then goes before the rest.
function rank(i, day, cold) {
  const id = String(i.id || ''), left = i.need ? gap(day, i.need) : null;
  if (left !== null && left <= 1) return Math.max(0, left);
  if (/^nb-/.test(id)) return 2;
  if (/^cs-/.test(id)) return 2.5;
  if (cold && left === 2) return 2.4;
  if (/^(cu|lr|lc)-/.test(id)) return 3;
  if (left !== null) return 4;
  if (i.kind === 'block' && !/^dr-/.test(id)) return 5;
  return /^Logged error/.test(i.sub || '') ? 6 : /^dr-/.test(id) ? 8 : 7;
}

const dayWord = (key, today) => {
  const n = gap(today, key), at = new Date(`${key}T12:00:00Z`), f = (o) => at.toLocaleDateString('en-CA', { timeZone: 'UTC', ...o });
  return n < 0 ? 'overdue' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 ? f({ weekday: 'long' }) : f({ month: 'short', day: 'numeric' });
};
// Why it is on the list, in a few words.
export function whyOf(i, today) {
  const id = String(i.id || '');
  if (i.need) { const d = dayWord(i.need, today); return `${/^lp-/.test(id) ? 'lab' : /^ms-/.test(id) ? 'midterm' : 'due'} ${d}`.replace('due overdue', 'overdue'); }
  if (/^nb-/.test(id)) return 'you added it';
  if (/^cu-/.test(id)) return 'missed lecture';
  if (/^cs-/.test(id)) return 'notes closed';
  if (/^(lr|lc)-/.test(id)) return / · from /.test(i.sub || '') ? 'earlier lecture' : 'from the lecture';
  return /^Logged error/.test(i.sub || '') ? 'logged error' : /^dr-/.test(id) || i.kind === 'review' ? 'review' : '';
}

// The open work of one day, first to last, each with the minutes still in it. `log`: study entries { s, m, i }, `since`:
// when the plan was made. Time he put in after that comes off here; everything earlier is already in the plan.
export function orderDay(day, { now, isDone = () => false, log = [], since = Infinity }) {
  const today = keyOf(now), here = day.key === today, spent = {};
  if (here) for (const e of log) if (e && e.i && e.m > 0 && e.s + e.m * 60e3 > since) spent[baseId(e.i)] = (spent[baseId(e.i)] || 0) + e.m;
  const work = (day.items || []).filter((i) => isWork(i) && !isDone(i)), cold = work.some((i) => /^cs-/.test(String(i.id || '')));
  const list = work.map((i, n) => ({ i, n, r: rank(i, day.key, cold), wait: here && i.from > now ? i.from : 0 }));
  list.sort((a, b) => (a.wait > 0) - (b.wait > 0) || a.wait - b.wait || a.r - b.r || String(a.i.need || '').localeCompare(String(b.i.need || '')) || (a.i.from || 0) - (b.i.from || 0) || (a.i.at || 0) - (b.i.at || 0) || a.n - b.n);
  return list.map(({ i, wait }) => {
    const b = baseId(i.id), full = minsOf(i), off = Math.min(spent[b] || 0, full);
    if (off) spent[b] -= off;
    return { ...i, left: Math.max(5, full - off), why: whyOf(i, today), wait };
  });
}
export const sumLeft = (list) => list.reduce((t, i) => t + i.left, 0);

// Today for the Today screen, in the shape of dayAhead: `act` is the first thing he can start, `todo` what comes after it,
// `set` what has a time of its own (classes, things due today). Nothing here is ever "missed".
export function orderAhead(day, opt) {
  const { now, isDone = () => false } = opt, a = dayAhead(day.items, now, isDone), list = orderDay(day, opt);
  const act = list[0] && !list[0].wait ? list[0] : null, todo = act ? list.slice(1) : list;
  const open = new Set(list.map((i) => baseId(i.id)));
  const set = (day.items || []).filter((i) => !isWork(i) && i.kind !== 'meal' && !a.past.includes(i) && !(i.kind === 'task' && open.has(baseId(i.id))));
  return { event: a.event, act, missed: [], left: list.length, min: sumLeft(list), todo, set, rows: [...todo, ...set], past: a.past };
}

// Minutes studied today and yesterday, for the planner.
export function studiedOf(log, now, cap = 180) {
  const day = midnight(now), out = { today: 0, before: 0 };
  for (const e of log || []) if (e && e.m > 0 && e.s <= now) { const m = Math.min(e.m, cap); if (e.s >= day) out.today += m; else if (e.s >= day - DAY) out.before += m; }
  return out;
}
