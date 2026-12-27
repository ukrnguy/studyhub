// The comparisons Torque's weekly writer works from. Pure functions: they read what the sync already has and return
// "FACT | tag | sentence" rows, only where something stands out. Marks go to the private Todoist note, never to logs.
import { courseInfo, lectureIn, codeIn } from '../public/courses.js';

const H = 3600e3, DAY = 24 * H, OFF = 6 * H;
const local = (ms) => new Date(ms - OFF);
const dayKey = (ms) => local(ms).toISOString().slice(0, 10);
const clock = (ms) => local(ms).toISOString().slice(11, 16);
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekday = (ms) => WD[local(ms).getUTCDay()];
const avg = (xs) => xs.reduce((t, x) => t + x, 0) / xs.length;
const group = (xs, f) => { const o = {}; for (const x of xs) (o[f(x)] ||= []).push(x); return o; };
const span = (h) => (Math.abs(h) >= 48 ? `${Math.round(Math.abs(h) / 24)} days` : `${Math.round(Math.abs(h) * 10) / 10} h`);

// Topics that keep costing marks, from the mistake bank.
export function mistakeFacts(sessions) {
  const out = [];
  for (const [course, list] of Object.entries(group((sessions || []).filter((s) => s.mistake), (s) => s.course))) {
    const top = Object.entries(group(list, (s) => s.topic)).sort((a, b) => b[1].length - a[1].length).slice(0, 4);
    if (list.length < 4 || top[0][1].length < 2) continue;
    out.push({ tag: 'mistakes', text: `${course}: ${list.length} logged mistakes. ${top.map(([t, l]) => `${t} ${l.length}`).join('; ')}. Examples: ${top.slice(0, 2).map(([, l]) => l[0].err.slice(0, 110)).join(' / ')}` });
  }
  return out;
}

// The course handed in earliest against the one handed in latest.
export function timingFacts(byCourse) {
  const c = (byCourse || []).filter((x) => x.count >= 4 && x.medianMarginH != null).sort((a, b) => b.medianMarginH - a.medianMarginH);
  if (c.length < 2) return [];
  const a = c[0], z = c[c.length - 1];
  if (a.medianMarginH - z.medianMarginH < 18) return [];
  return [{ tag: 'homework timing', text: `Typical hand-in: ${a.course} ${span(a.medianMarginH)} early (${a.count} items), ${z.course} ${span(z.medianMarginH)} ${z.medianMarginH < 0 ? 'late' : 'before the deadline'} (${z.count} items, ${z.late} late).` }];
}

// Homework marks that promised more than the exam gave.
export function homeworkVsExam(courses) {
  const out = [];
  for (const c of courses || []) {
    const isExam = (m) => /\b(midterm|final exam|lab exam)\b/i.test(m.n), isHome = (m) => /\b(assignment|homework|hw|quiz|q)\s*#?\d*\b/i.test(m.n);
    const ex = (c.marks || []).filter(isExam), hw = (c.marks || []).filter((m) => !isExam(m) && isHome(m));
    if (!ex.length || hw.length < 3) continue;
    const e = avg(ex.map((m) => m.p)), h = avg(hw.map((m) => m.p));
    if (h - e >= 12) out.push({ tag: 'homework against exams', text: `${c.code}: homework and quizzes average ${Math.round(h)}% (${hw.length} items), exams ${Math.round(e)}% (${ex.length}).` });
  }
  return out;
}

// Next week's timetable: the long gaps between lectures of one course, days with a single real break, early starts, free stretches.
export function timetableFacts(calItems, now) {
  const seen = new Set(), items = (calItems || []).map((i) => ({ title: String(i.title || ''), s: +i.start, e: +i.end, allDay: i.allDay }))
    .filter((i) => !i.allDay && i.s > now && i.s < now + 14 * DAY && courseInfo(codeIn(i.title)) && /\b(LEC|LAB|SEM)\b/i.test(i.title))
    .sort((a, b) => a.s - b.s).filter((i) => { const k = `${i.title}@${i.s}`; return seen.has(k) ? false : seen.add(k); });
  const out = [], gaps = [];
  for (const [code, l] of Object.entries(group(items.filter((i) => lectureIn(i.title)), (i) => lectureIn(i.title)))) {
    for (let n = 1; n < l.length; n++) gaps.push({ code, from: l[n - 1], to: l[n], d: (l[n].s - l[n - 1].e) / DAY });
  }
  const wide = Object.values(group(gaps.filter((g) => g.d >= 4 && g.d < 7), (g) => g.code)).map((l) => l[0]);
  if (wide.length) out.push({ tag: 'course gap', text: wide.map((g) => `${g.code}: lecture ends ${weekday(g.from.e)} ${clock(g.from.e)}, the next one is ${weekday(g.to.s)} ${clock(g.to.s)}, ${Math.round(g.d)} days later.`).join(' ') });
  const days = Object.values(group(items, (i) => dayKey(i.s))).map((l) => {
    const breaks = [];
    let end = l[0].e;
    for (const i of l.slice(1)) { if (i.s - end >= 30 * 60e3) breaks.push([end, i.s]); end = Math.max(end, i.e); }
    return { l, s: l[0].s, e: end, breaks };
  });
  const long = days.filter((d) => d.e - d.s >= 6 * H && d.breaks.length <= 1).sort((a, b) => (b.e - b.s) - (a.e - a.s))[0];
  if (long) out.push({ tag: 'long day', text: `${weekday(long.s)} ${dayKey(long.s)}: class from ${clock(long.s)} to ${clock(long.e)}, ${long.breaks.length ? `one break, ${clock(long.breaks[0][0])} to ${clock(long.breaks[0][1])}` : 'no break of 30 min'}.` });
  const early = [...new Set(days.filter((d) => clock(d.s) <= '08:30').map((d) => `${weekday(d.s)} ${clock(d.s)}`))];
  if (early.length) out.push({ tag: 'early start', text: `Early starts: ${early.join(', ')}.` });
  const free = [...new Set(days.flatMap((d) => d.breaks.filter(([a, b]) => b - a >= 2 * H).map(([a, b]) => `${weekday(a)} ${clock(a)} to ${clock(b)}`)))];
  if (free.length) out.push({ tag: 'free stretch', text: `Free between classes: ${free.join('; ')}.` });
  return out;
}

// Study time by course over four weeks, when one course gets far less than the others.
export function neglectFacts(focusLog, current, now) {
  const min = Object.fromEntries((current || []).map((c) => [c, 0]));
  for (const e of focusLog || []) if (e && e.m > 0 && e.s > now - 28 * DAY && e.c in min) min[e.c] += Math.min(e.m, 180);
  const rows = Object.entries(min).sort((a, b) => a[1] - b[1]), total = rows.reduce((t, r) => t + r[1], 0);
  if (rows.length < 3 || total < 600 || rows[0][1] > (total / rows.length) * 0.4) return [];
  return [{ tag: 'neglected course', text: `Study time, last 4 weeks: ${rows.map(([c, m]) => `${c} ${Math.round(m / 6) / 10} h`).join(', ')}.` }];
}

// Hours of the day when he finishes what he starts, and when he doesn't.
export function hourFacts(focusLog) {
  const part = (e) => { const h = local(e.s).getUTCHours(); return h < 12 && h >= 5 ? 'before noon' : h >= 12 && h < 17 ? 'noon to 17:00' : h >= 17 && h < 21 ? '17:00 to 21:00' : 'after 21:00'; };
  const runs = (focusLog || []).filter((e) => e && e.s && e.p >= 15 && e.m >= 5);
  const rows = Object.entries(group(runs, part)).filter(([, l]) => l.length >= 6).map(([k, l]) => ({ k, n: l.length, r: l.filter((e) => e.f).length / l.length })).sort((a, b) => b.r - a.r);
  if (rows.length < 2 || rows[0].r - rows[rows.length - 1].r < 0.2) return [];
  const a = rows[0], z = rows[rows.length - 1];
  return [{ tag: 'best hours', text: `Blocks finished: ${Math.round(a.r * 100)}% ${a.k} (${a.n} blocks), ${Math.round(z.r * 100)}% ${z.k} (${z.n} blocks).` }];
}

export function voiceFacts({ now, sessions, byCourse, courses, calItems, focusLog, current, insight }) {
  return [
    ...mistakeFacts(sessions), ...homeworkVsExam(courses), ...timingFacts(byCourse), ...neglectFacts(focusLog, current, now),
    ...hourFacts(focusLog), ...timetableFacts(calItems, now), ...((insight && insight.lines) || []).map((text) => ({ tag: 'sleep and pace', text })),
  ].slice(0, 16);
}

const flat = (x, n) => String(x).replace(/[|\n]/g, '/').slice(0, n);
export const factLines = (facts) => facts.map((f) => `FACT | ${f.tag} | ${flat(f.text, 420)}`);

// Every line he has had lately and what became of it, so the writer never repeats one and drops what Vlad already knew.
export function voiceHistory(history, items, now) {
  const byId = Object.fromEntries((history || []).map((h) => [h.id, h]));
  for (const i of items) byId[i.id] ||= { id: i.id, kind: i.kind, tag: i.tag, text: i.text, at: now };
  return Object.values(byId).sort((a, b) => a.at - b.at).slice(-60);
}
export const saidLines = (history, said) => (history || []).map((h) => `SAID | ${((said || {})[h.id] || {}).v || 'not shown'} | ${h.kind} | ${flat(h.tag, 40)} | ${flat(h.text, 90)}`);
