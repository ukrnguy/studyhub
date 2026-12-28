// The neglected-course warning: a course well under its planned study time for a week, while it has a test or work coming up.
// The sync remembers each day's plan for the week ahead and publishes the one from a week ago (week.watch). The app compares it
// with the time logged since, so the warning goes as soon as the time is put in. Torque says it, at most once a week per course.
import { COURSES, TERM, codeFromSlug, codeIn, slug } from './courses.js';
import { isWork, minsOf } from './day.js';

const MIN = 60e3, H = 3600e3, DAY = 24 * H;
const UNDER = 0.5;            // "well under": less than half of what was planned
const LEAST = 60;             // a week planned under this is too small to judge
const TEST_LEAST = 90;        // with a test coming, a course should get this much a week even if the plan held less
const TEST_DAYS = 21, WORK_DAYS = 10;
const UNTIMED = 25;           // a review ticked off without the timer that wasn't in the plan of a week ago
export const BLOCK_MIN = 45;
export const dayOf = (ms) => new Date(ms - 6 * H).toISOString().slice(0, 10);
const midnight = (key) => Date.parse(`${key}T06:00:00Z`);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const TEST = /\b(midterm|exam|test)\b|\bfinal\s*$/i;
const NOT_WORK = /\b(survey|pick up|return|register|sign up|see |attend|pickup)\b/i;

// ---------- the sync's half ----------
// { day: [{ id, c: course, m: minutes }] }: the first plan of each day, for the seven days from it. Ten days are kept.
export function keepSnapshots(snaps, days) {
  const today = days[0].key, by = {};
  if (!(snaps || {})[today]) {
    for (const i of days.slice(0, 7).flatMap((d) => d.items || [])) {
      const code = isWork(i) && i.id ? codeIn(i.title) : '';
      if (!code) continue;
      const id = String(i.id).split('~')[0];
      (by[id] ||= { id, c: code, m: 0 }).m += minsOf(i);
    }
  }
  const all = { [today]: Object.values(by), ...snaps };
  return Object.fromEntries(Object.keys(all).sort().slice(-10).map((k) => [k, all[k]]));
}

// The nearest test within three weeks, or else the nearest work within ten days, for each course. Nothing due today counts.
export function comingUp({ now, tasks = [], calItems = [], exams = [], midterms = [] }) {
  const today = dayOf(now), out = {};
  const add = (code, name, date, test) => {
    const d = daysBetween(today, date), was = out[code];
    if (!code || !(d >= 1 && d <= (test ? TEST_DAYS : WORK_DAYS))) return;
    if (!was || (test && !was.test) || (test === was.test && date < was.date)) out[code] = { name, date, test };
  };
  const testName = (t) => (/midterm/i.test(t) ? 'midterm' : /lab exam/i.test(t) ? 'lab exam' : /\bfinal\b/i.test(t) ? 'final' : /\btest\b/i.test(t) ? 'test' : 'exam');
  for (const t of tasks) {
    if (!t.due || NOT_WORK.test(t.content)) continue;
    const code = codeIn(t.content), test = TEST.test(t.content);
    const name = test ? testName(t.content) : t.content.replace(new RegExp(code.replace(/ /g, ' ?'), 'i'), '').replace(/^[\s:·—–-]+/, '').trim().slice(0, 40) || 'homework';
    add(code, name, String(t.due.date).slice(0, 10), test);
  }
  for (const c of calItems) if (TEST.test(c.title || '')) add(codeIn(c.title), testName(c.title), c.allDay ? c.start.toISOString().slice(0, 10) : dayOf(c.start.getTime()), true);
  for (const e of exams) add(e.code, 'final', e.date, true);
  for (const m of midterms) add(m.code, 'midterm', m.date, true);
  return out;
}

// What the app needs: the plan of a week ago (up to two days older when a day's sync was missed) and what is coming up.
export function watchOf(snaps, ahead, now) {
  const today = dayOf(now), from = Object.keys(snaps || {}).sort().filter((k) => k >= TERM.start && daysBetween(k, today) >= 7).pop();
  return from && daysBetween(from, today) <= 9 ? { from, items: snaps[from], ahead } : null;
}

// ---------- the app's half ----------
const codeOfId = (id) => {
  const rv = id.match(/^rv-(.+)$/);
  if (rv) return (COURSES.find((c) => rv[1].startsWith(`${c.code.toLowerCase().replace(/ /g, '-')}-`)) || {}).code || '';
  const m = id.match(/^(?:lp|pl|cu|nb|ms)-([a-z]+\d{3})-/);
  return m ? codeFromSlug(m[1]) : '';
};
// Minutes per course since `from`: timer runs, lecture checks and Claude sessions, plus planned work finished without a timer.
function doneSince(state, log, watch) {
  const c = state.controls || {}, since = midnight(watch.from), out = {}, timed = {};
  const add = (code, m) => { if (code && m > 0) out[code] = (out[code] || 0) + m; };
  for (const e of log) {
    if (!(e.s >= since)) continue;
    const m = Math.min(e.m || 0, 180); add(e.c, m);
    if (e.i) timed[e.i] = (timed[e.i] || 0) + m;
  }
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake && s.at >= since) add(s.course, Math.min(s.min || 0, 120));
  const todos = state.data.week.todos, open = todos && new Set(todos.map((t) => t.id)), planned = new Set(watch.items.map((i) => i.id));
  const ticked = (id) => (c.doneAt || {})[id] >= since || (c.reviewed || {})[id] >= since;
  // A Todoist to-do that is no longer open was finished there. The planner's own ids (rv-, lp-, lc-…) never are in Todoist.
  for (const { id, c: code, m } of watch.items) if (ticked(id) || (open && !/^[a-z]{2}-/.test(id) && !open.has(id))) add(code, m - (timed[id] || 0));
  for (const id of new Set([...Object.keys(c.doneAt || {}), ...Object.keys(c.reviewed || {})])) if (!planned.has(id) && ticked(id) && !timed[id]) add(codeOfId(id), UNTIMED);
  return out;
}
export const span = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const whenIn = (d) => (d === 1 ? 'tomorrow' : d >= 13 && d <= 15 ? 'in 2 weeks' : d >= 20 ? 'in 3 weeks' : `in ${d} days`);

// The course to warn about, or null. log: the app's study log. again: he tapped, so today's warning may be repeated.
export function neglected(state, log, now, again = false) {
  const watch = (state.data.week || {}).watch, said = (state.controls || {}).neglect || {}, today = dayOf(now);
  if (!watch || !watch.items) return null;
  const quiet = (code) => { const s = said[code]; return s && s.at > now - 7 * DAY && !(again && !s.add && dayOf(s.at) === today); };
  if (!again && Object.values(said).some((s) => s && dayOf(s.at || 0) === today)) return null;
  const done = doneSince(state, log, watch), plan = {};
  for (const { c: code, m } of watch.items) plan[code] = (plan[code] || 0) + m;
  const days = daysBetween(watch.from, today) + 1, found = [];
  for (const [code, a] of Object.entries(watch.ahead || {})) {
    const left = daysBetween(today, a.date), goal = Math.max(plan[code] || 0, a.test ? TEST_LEAST : 0), min = Math.round(done[code] || 0);
    if (left < 1 || goal < LEAST || min >= goal * UNDER || quiet(code)) continue;
    // What makes it land: his own minutes next to where the time did go (or the plan), then where this pace leads.
    const [top, most] = Object.entries(done).filter(([c]) => c !== code).sort((x, y) => y[1] - x[1])[0] || ['', 0];
    const than = most >= 60 && most >= 2 * min ? { code: top, min: Math.round(most) } : { code: '', min: Math.round(goal) };
    const pace = Math.round((min / days) * left / 5) * 5;
    const next = a.test ? `The ${a.name} is ${whenIn(left)}.` : `${a.name} is due ${whenIn(left)}.`;
    const punch = a.test ? `At this pace you walk in with ${pace ? span(pace) : 'nothing'} more.` : '';
    const versus = than.code ? `${than.code} got ${span(than.min)}.` : plan[code] >= LEAST ? `Your plan had ${span(than.min)}.` : '';
    found.push({ code, min, days, left, test: !!a.test, share: min / goal, than: versus ? than : null, next, punch,
      text: [`${min ? span(min) : 'Nothing'} on ${code} in ${days} days.`, versus, next, punch].filter(Boolean).join(' ') });
  }
  return found.sort((a, b) => b.test - a.test || a.left - b.left || a.share - b.share)[0] || null;
}

// The first free 45 minutes today or in the next three days: the afternoon first, then the rest of the day until 21:00.
export function freeSlot(days, now) {
  const len = BLOCK_MIN * MIN, step = 15 * MIN;
  for (const d of (days || []).slice(0, 4)) {
    const day = midnight(d.key);
    const busy = (d.items || []).filter((i) => i.at && i.end && i.kind !== 'task').map((i) => { const pad = i.kind === 'meal' ? 0 : 15 * MIN; return [i.at - pad, i.end + pad]; });
    for (const [a, b] of [[13, 18], [9, 21]]) {
      for (let t = Math.max(day + a * H, Math.ceil((now + 10 * MIN) / step) * step); t + len <= day + b * H; t += step) {
        if (!busy.some(([s, e]) => t < e && t + len > s)) return { at: t, end: t + len };
      }
    }
  }
  return null;
}
export const blockId = (code, now) => `nb-${slug(code)}-${dayOf(now)}`;
const hm = (ms) => new Date(ms - 6 * H).toISOString().slice(11, 16);
export const addedItem = (code, a) => ({ kind: 'block', id: a.id, title: `${code} study block`, sub: 'You added this one', at: a.at, end: a.end, time: `${hm(a.at)}–${hm(a.end)}` });
export const addedBlocks = (neglect) => Object.entries(neglect || {}).filter(([, n]) => n && n.add && n.add.at).map(([code, n]) => ({ code, ...n.add }));

// The plan with blocks he added since the last sync, so they show at once. After that the planner places them itself.
export function withAdded(week, controls) {
  const fresh = addedBlocks((controls || {}).neglect).filter((a) => a.made > Date.parse((week || {}).updatedAt || 0));
  if (!fresh.length) return week;
  return { ...week, days: (week.days || []).map((d) => {
    const mine = fresh.filter((a) => dayOf(a.at) === d.key && !(d.items || []).some((i) => i.id === a.id));
    return mine.length ? { ...d, plannedMin: (d.plannedMin || 0) + mine.length * BLOCK_MIN, items: [...d.items, ...mine.map((a) => addedItem(a.code, a))].sort((x, y) => (x.at || 0) - (y.at || 0)) } : d;
  }) };
}
