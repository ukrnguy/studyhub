// The sync's half of midterm mode: finds the midterms, publishes their topics and stored questions (hub/midterm), and tells
// the planner what to place. The rules are in public/midterm.js. Pure; the sync does the reading and saving.
import { WINDOW, daysTo, defaultTested, detect, gapsOf, listMidterms, topicsFor } from '../public/midterm.js';

const KEEP = 45;   // days a midterm that was written stays known, so its lost marks can be tagged

// Returns { doc: for hub/midterm, plan: for buildWeek, state: kept for the next sync, alerts }.
export function midtermData({ calItems = [], tasks = [], controls = {}, topics = [], bank = null, kinds = {}, solved = {}, grades = {}, prev = {}, now, codes = [] }) {
  const found = detect({ calItems, tasks }), have = new Set(found.map((m) => m.id));
  // One that was written leaves the calendar feed after a week; one still ahead that vanishes was moved or called off.
  const past = (prev.midterms || []).filter((m) => !have.has(m.id) && daysTo(m.date, now) < 0);
  const auto = [...past, ...found].filter((m) => daysTo(m.date, now) >= -KEEP).sort((a, b) => a.date.localeCompare(b.date));
  const mt = controls.mt || {}, all = listMidterms(auto, mt), byCourse = topicsFor(topics, bank, [...new Set([...codes, ...all.map((m) => m.code)])]);
  const list = all.filter((m) => daysTo(m.date, now) >= 0).map((m) => ({ ...m, tested: defaultTested(m, byCourse[m.code], all, (mt.topics || {})[m.id]) }));
  // The questions go out a day early, and only for the courses that need them.
  const near = new Set(list.filter((m) => daysTo(m.date, now) <= WINDOW + 1).flatMap((m) => (byCourse[m.code] || []).map((t) => t.k)));
  const B = bank || {}, pick = (part, keyOf) => Object.fromEntries(Object.entries(B[part] || {}).filter(([id, x]) => near.has(keyOf(id, x))));
  const pool = { topics: pick('topics', (k) => k), qs: pick('qs', (_, q) => q.k), papers: pick('papers', (_, p) => p.k), ideas: pick('ideas', (k) => k) };
  // Two midterms close together share the sessions by weight and by open gaps.
  const score = {};
  for (const m of list) {
    const part = (((grades.courses || []).find((c) => c.code === m.code) || {}).components || []).find((k) => /midterm/i.test(k.name));
    score[m.id] = ((part && part.weight) || 25) * (1 + gapsOf({ m, pool, quiz: controls.quiz || {}, solved, kinds, now }).gaps.length);
  }
  const told = new Set(prev.midTold || []), starts = list.filter((m) => { const d = daysTo(m.date, now); return d >= 1 && d <= WINDOW && !told.has(m.id); });
  const alerts = starts.map((m) => { const d = daysTo(m.date, now); return { tag: 'midterm', title: `${m.code} midterm ${d === 1 ? 'tomorrow' : `in ${d} days`}`, body: 'Short sessions on the tested topics are in your plan.', detail: `${m.tested.length} topics are on the list. If the midterm covers something else, tap Topics on its card on Today and change it.\n\nThe first session finds your gaps. Five or six days before, you rehearse against the clock, and the sessions after it fix what that shows. Your other courses keep their short daily reviews.` }; });
  return { doc: { auto, topics: byCourse, pool }, plan: { list, done: controls.doneAt || {}, score }, state: { midterms: auto, midTold: [...told, ...starts.map((m) => m.id)].slice(-40) }, alerts };
}
