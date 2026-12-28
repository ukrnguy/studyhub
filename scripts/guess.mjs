// How long a task will really take, learned from whole tasks: every timer session on it added up, against the plain guess
// for that kind of work. (It used to learn from the last session only, so work done in three sittings looked quick.)
import { estimateMinutes } from './plan.mjs';

export const PRIOR = 1.25;                    // before he has timed anything: people underestimate by about a quarter
const PULL = 2, LO = 0.5, HI = 3;             // the prior counts as two tasks; one odd task cannot move a guess far
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const kindOf = (title) => (/\breport\b|post-?lab/i.test(title) ? 'report' : /\blab\b/i.test(title) ? 'lab' : /quiz/i.test(title) ? 'quiz'
  : /assignment|homework|\bhw ?\d*\b|problem set|webwork|worksheet/i.test(title) ? 'homework' : 'other');

// Finished to-dos with their full time. openIds: to-dos still open in Todoist, whose totals are not final yet.
// guesses: the plain guess each to-do had while it was open (a "Minutes:" line counts); the title's own guess otherwise.
export function finishedTasks(log, openIds, guesses = {}) {
  const by = {};
  for (const e of log || []) {
    if (!e || !(e.m > 0) || !e.i || /^[a-z]{2}-/.test(e.i) || openIds.has(e.i)) continue;   // the app's own blocks have set lengths
    const o = (by[e.i] ||= { min: 0, title: '', course: '', guess: guesses[e.i] || 0, last: 0 });
    o.min += Math.min(e.m, 180); o.title ||= e.t || ''; o.course ||= e.c || ''; o.last = Math.max(o.last, e.s || 0);
  }
  return Object.values(by).filter((o) => o.min >= 10 && o.title)
    .map((o) => ({ ...o, kind: kindOf(o.title), ratio: clamp(o.min / (o.guess || estimateMinutes(o.title)), LO, HI) })).sort((a, b) => b.last - a.last);
}
// The factor for one task: the same kind of work in the same course counts full, in another course half.
export function factor(done, title, course) {
  const kind = kindOf(title);
  let w = PULL, sum = PULL * Math.log(PRIOR);
  for (const t of done) if (t.kind === kind) { const k = t.course === course ? 1 : 0.5; w += k; sum += k * Math.log(t.ratio); }
  return Math.round(clamp(Math.exp(sum / w), 0.8, 2.5) * 100) / 100;
}
// What the last few like it took, for the line under a guess: { n, lo, hi } in minutes, or null under two.
export function basis(done, title, course) {
  const like = done.filter((t) => t.kind === kindOf(title) && t.kind !== 'other' && t.course === course).slice(0, 3).map((t) => t.min);
  return like.length < 2 ? null : { n: like.length, lo: Math.min(...like), hi: Math.max(...like) };
}
