// The sync's half of Cold Start: builds the stored problems, chooses the week's set once, publishes it (hub/cold) and tells the
// planner which weeks have one. The rules are in public/cold.js. Pure apart from reading the content files.
import { readFileSync, readdirSync } from 'node:fs';
import { loadPacks } from './finals.mjs';
import { dayKey } from './plan.mjs';
import { lectureIn } from '../public/courses.js';
import { STEP_MIN } from '../public/review.js';
import { COLD, coldWeek, isOff, numbersIn, pickCold } from '../public/cold.js';

const MIN_PER_MARK = 1.25;
// CHEM 103 problems from the Finals Mode drills, each with a second version (content/cold/). recs: controls.fm.q; a question he
// has already answered there is no longer cold.
export function drillPool(recs = {}, dir = new URL('../content/cold/', import.meta.url)) {
  const packs = Object.fromEntries(loadPacks().map((p) => [p.id, p]));
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')).problems).flatMap((c) => {
    const [pack, id] = c.src.split('/'), q = packs[pack] && packs[pack].questions.find((x) => x.id === id);
    if (!q) throw new Error(`content/cold: no question ${c.src}`);
    if ((recs[pack] || {})[id]) return [];
    // Some marking lines are shortened in the pack; the solution has the whole step.
    const scheme = q.scheme.map((l, n) => ({ m: l.m, t: /\.\.\.$/.test(l.t) && q.solution.length === q.scheme.length ? q.solution[n] : l.t }));
    const alt = { q: c.alt.q, given: c.alt.given || c.given || '', a: c.alt.answer, num: c.alt.num || [], scheme: c.alt.scheme };
    return [{ id: c.src, k: '', topic: q.topic, group: c.group, easy: !!c.easy, min: Math.round(q.marks * MIN_PER_MARK), marks: q.marks, q: q.q, given: c.given || '', a: q.answer, num: c.num || [], scheme, alt }];
  });
}
const linesOf = (text, a) => { const l = String(text || '').split(/\s*(?:^|\s)\d\)\s+/).map((x) => x.trim()).filter(Boolean); return (l.length ? l : [`Answer: ${a}`]).map((t) => ({ m: 1, t })); };
// This term's paper problems whose topic was taught at least a week before `key`.
export function winterPool(bank, key) {
  const T = (bank || {}).topics || {}, limit = new Date(Date.parse(key) - 7 * 86400e3).toISOString().slice(0, 10);
  return Object.entries((bank || {}).papers || {}).filter(([, p]) => (T[p.k] || {}).course === COLD.code && p.at <= limit).sort((a, b) => a[1].at.localeCompare(b[1].at) || a[0].localeCompare(b[0])).map(([id, p]) => {
    const one = (x) => ({ q: x.p, given: '', a: x.a, num: numbersIn(x.a), scheme: linesOf(x.s, x.a) }), v = one(p);
    return { id, k: p.k, topic: T[p.k].topic, group: p.k, easy: false, min: STEP_MIN.solve, marks: v.scheme.length, ...v, alt: p.again ? one(p.again) : null };
  });
}

// Returns { doc: for hub/cold, plan: for buildWeek, state: kept for the next sync }. mids: every known midterm, past ones too.
export function coldData({ now, calItems = [], controls = {}, bank = null, mids = [], exams = [], prev = {}, drills = null }) {
  const was = prev.cold || {}, on = !isOff(controls), empty = { id: '', set: [] };
  if (!on) return { doc: empty, plan: { on, weeks: [] }, state: { weeks: was.weeks || [] } };
  const done = controls.doneAt || {}, log = (controls.cs || {}).log || {};
  const lectures = calItems.filter((it) => !it.allDay && lectureIn(it.title) === COLD.code).map((it) => ({ key: dayKey(it.start), end: it.end.getTime() }));
  const weeks = coldWeek({ now, lectures, done, mids, exams, weeks: was.weeks || [] }), open = weeks.find((w) => w.key <= dayKey(new Date(now)));
  if (!open) return { doc: empty, plan: { on, weeks }, state: { weeks: was.weeks || [] } };
  // Todoist could not be read this time: the choice waits, so this term's problems are not left out.
  if (!bank && was.id !== open.id) return { doc: empty, plan: { on, weeks }, state: { weeks: was.weeks || [] } };
  // Chosen once, so the set he sees on Thursday is the one waiting on Sunday.
  const set = was.id === open.id && (was.set || []).length ? was.set : pickCold({ key: open.key, winter: winterPool(bank, open.key), drills: drills || drillPool((controls.fm || {}).q), log });
  if (!set.length) return { doc: empty, plan: { on, weeks: weeks.filter((w) => w !== open) }, state: { weeks: was.weeks || [] } };
  return { doc: { id: open.id, set }, plan: { on, weeks }, state: { id: open.id, set, weeks: [...new Set([...(was.weeks || []), open.id])].slice(-8) } };
}
