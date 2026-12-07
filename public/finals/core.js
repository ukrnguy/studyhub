// Finals Mode: pure logic (no page, no network) so it can be tested.
const DAY = 86400e3;
export const TZ = 6 * 3600e3;                                   // Alberta is UTC-6 all year
export const dayKey = (ms) => new Date(ms - TZ).toISOString().slice(0, 10);
export const daysLeft = (date, now) => Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(dayKey(now) + 'T00:00:00Z')) / DAY);
export const examAt = (f) => Date.parse(`${f.date}T${f.start || '09:00'}:00-06:00`);
export function countdown(target, now) {
  const s = Math.max(0, Math.floor((target - now) / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60, done: s === 0 };
}
export const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), p = (n) => String(n).padStart(2, '0'); return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };

// One question: open (never marked), lost (marks missing), assisted (full, but with hints), secured (full, no hints).
export function qState(q, rec) {
  if (!rec || typeof rec.s !== 'number') return 'open';
  if (rec.s < q.marks) return 'lost';
  return rec.h > 0 ? 'assisted' : 'secured';
}
export function packStats(pack, recs = {}) {
  const out = { total: 0, banked: 0, secured: 0, attempted: 0, count: pack.questions.length, open: 0, lost: 0, assisted: 0, done: 0 };
  for (const q of pack.questions) {
    const st = qState(q, recs[q.id]);
    out.total += q.marks;
    if (st !== 'open') { out.attempted++; out.banked += Math.min(q.marks, recs[q.id].s); }
    if (st === 'secured') { out.secured += q.marks; out.done++; }
    out[st === 'secured' ? 'done' : st] += st === 'secured' ? 0 : 1;
  }
  out.allSecured = out.done === out.count;
  return out;
}
// What to do next: first the untouched questions in exam order, then the biggest losses, then the assisted ones.
export function nextQuestion(pack, recs = {}, skip = null) {
  const by = (st) => pack.questions.filter((q) => qState(q, recs[q.id]) === st && q.id !== skip);
  const open = by('open');
  if (open.length) return open[0];
  const lost = by('lost').sort((a, b) => (b.marks - recs[b.id].s) - (a.marks - recs[a.id].s));
  return lost[0] || by('assisted').sort((a, b) => b.marks - a.marks)[0] || (skip ? nextQuestion(pack, recs) : null);
}
export function topicStats(pack, recs = {}) {
  const map = new Map();
  for (const q of pack.questions) {
    const t = map.get(q.topic) || { topic: q.topic, marks: 0, got: 0, first: q.id, open: null };
    t.marks += q.marks;
    const r = recs[q.id];
    if (r) t.got += Math.min(q.marks, r.s || 0);
    if (!t.open && qState(q, r) !== 'secured') t.open = q.id;
    map.set(q.topic, t);
  }
  return [...map.values()].sort((a, b) => (b.marks - b.got) - (a.marks - a.got) || b.marks - a.marks);
}
// Timed runs open once every mark is secured, or two days before the exam whatever the state.
export const timedOpen = (stats, left) => stats.allSecured || left <= 2;
export function orders(left) {
  if (left <= 0) return 'Exam day';
  if (left === 1) return 'Light review of lost marks. Sleep early.';
  if (left === 2) return 'Timed run. Mark it hard.';
  if (left === 3) return 'Secure: redo every lost mark without hints';
  return 'Learn: work the mock untimed';
}
export function campaign(date, now, max = 6) {
  const n = daysLeft(date, now), out = [];
  for (let i = 0; i <= Math.min(n, max - 1); i++) {
    const left = n - i, ms = now + i * DAY;
    out.push({ key: dayKey(ms), label: new Date(ms - TZ).toLocaleDateString('en-CA', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }), left, today: i === 0, order: orders(left) });
  }
  if (n >= max) out[out.length - 1] = { key: date, label: new Date(date + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }), left: 0, today: false, order: orders(0) };
  return out;
}
export const scoreOf = (q, ticks) => q.scheme.reduce((n, line, i) => n + (ticks[i] ? line.m : 0), 0);

export function markPrompt(q) {
  return [
    'You are a strict but fair calculus examiner. I attached a photo of MY handwritten solution to a PAST practice exam question.',
    `Question (${q.marks} marks, LaTeX): ${q.q}`,
    'Marking scheme (award a line only if it is clearly shown in my work):',
    ...q.scheme.map((l, i) => `${i + 1}. [${l.m}] ${l.t}`),
    `Verified final answer: ${q.answer}`,
    'First transcribe what you read. Then go through the scheme line by line: awarded or not, with one short reason. Then give the total and the one habit that would have saved the most marks.',
    'If any handwriting is unreadable, say so instead of guessing.',
  ].join('\n');
}
// The in-app scan asks for JSON. Anything malformed throws, so a bad reply never becomes a score.
export function parseScan(text, q) {
  const raw = String(text).replace(/^```(?:json)?\s*|\s*```$/g, '');
  const j = JSON.parse(raw);
  if (!j || !Array.isArray(j.lines)) throw new Error('unreadable reply');
  const ticks = q.scheme.map(() => false), why = q.scheme.map(() => '');
  for (const l of j.lines) {
    const i = Number(l.line) - 1;
    if (i >= 0 && i < ticks.length) { ticks[i] = l.awarded === true; why[i] = String(l.why || '').slice(0, 240); }
  }
  return { ticks, why, advice: String(j.advice || '').slice(0, 400), unreadable: String(j.unreadable || '').slice(0, 200) };
}

// Photo marking: is this failure worth trying the next Gemini model (missing, full, busy or too slow)?
export function tryNextModel(message) {
  return /404|not found|not supported|retired|429|quota|503|overloaded|abort|time(d )?.?out/i.test(String(message));
}

// ---------- pace, mistakes, XP and rank (all derived from the saved records, so nothing is stored twice) ----------
// Par time for a question: its share of the exam clock (a 120 minute, 100 mark exam gives 72 seconds a mark).
export const parSec = (pack, q) => Math.round((q.marks * pack.minutes * 60) / pack.total);
export const fmtSec = (s) => { s = Math.max(0, Math.round(s)); return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`; };
export function medalsOf(q, rec, par) {
  if (!rec || typeof rec.s !== 'number') return [];
  const out = [], full = rec.s >= q.marks;
  if (full && !(rec.h > 0) && (rec.tries || 1) === 1) out.push({ id: 'flawless', name: 'Flawless', why: 'Full marks, no hints, first try' });
  if (full && !(rec.h > 0) && (rec.tries || 1) > 1) out.push({ id: 'comeback', name: 'Comeback', why: 'Lost marks before, secured now' });
  if (full && rec.sec > 0 && par > 0 && rec.sec <= par) out.push({ id: 'fast', name: 'On pace', why: `Full marks inside the ${fmtSec(par)} par` });
  return out;
}
export function xpOfQuestion(pack, q, rec) {
  if (!rec || typeof rec.s !== 'number') return 0;
  const got = Math.min(q.marks, rec.s), st = qState(q, rec), par = parSec(pack, q);
  let xp = got * 10;
  if (st === 'secured') xp += q.marks * 5; else if (st === 'assisted') xp += q.marks * 2;
  if (medalsOf(q, rec, par).some((m) => m.id === 'fast')) xp += q.marks * 3;
  if (st === 'secured' && (rec.tries || 1) > 1) xp += q.marks * 2;
  return xp;
}
// packs: [{pack, recs}], runs: the filed timed runs.
export function xpTotal(packs, runs = []) {
  let xp = 0;
  for (const { pack, recs } of packs) for (const q of pack.questions) xp += xpOfQuestion(pack, q, (recs || {})[q.id]);
  for (const r of runs) xp += Math.round((r.score || 0) * 6);
  return xp;
}
export const RANKS = [[0, 'Recruit'], [300, 'Operator'], [800, 'Specialist'], [1400, 'Sergeant'], [2100, 'Lieutenant'], [2900, 'Captain'], [3800, 'Major'], [4800, 'Colonel'], [6000, 'Commander']];
export function rankOf(xp) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1][0]) i++;
  const lo = RANKS[i][0], hi = RANKS[i + 1] ? RANKS[i + 1][0] : null;
  return { i, name: RANKS[i][1], next: hi == null ? null : RANKS[i + 1][1], xp, toNext: hi == null ? 0 : hi - xp, pct: hi == null ? 100 : Math.round(((xp - lo) / (hi - lo)) * 100) };
}
// Consecutive newest questions that are fully secured. A slip resets it.
export function chainOf(items) {
  const list = items.filter((x) => x.rec && typeof x.rec.s === 'number').sort((a, b) => (b.rec.at || 0) - (a.rec.at || 0));
  let n = 0;
  for (const x of list) { if (qState(x.q, x.rec) === 'secured') n++; else break; }
  return n;
}
// Mark lines lost most often. rec.lc = {lineIndex: times lost}, kept across attempts.
export function mistakeLog(pack, recs = {}, limit = 6) {
  const out = [];
  for (const q of pack.questions) {
    const lc = (recs[q.id] || {}).lc || {};
    for (const [i, c] of Object.entries(lc)) if (q.scheme[i] && c > 0) out.push({ q, idx: Number(i), line: q.scheme[i], count: c, now: !!((recs[q.id] || {}).lost || []).includes(Number(i)) });
  }
  return out.sort((a, b) => b.count - a.count || Number(b.now) - Number(a.now) || b.line.m - a.line.m).slice(0, limit);
}
export function paceStats(pack, recs = {}) {
  const rows = [];
  for (const q of pack.questions) { const r = recs[q.id]; if (r && r.sec > 0) rows.push({ q, sec: r.sec, par: parSec(pack, q), tot: r.tot || r.sec, tries: r.tries || 1 }); }
  const total = rows.reduce((n, x) => n + (x.tot || x.sec), 0);
  return { rows: rows.sort((a, b) => b.sec / b.par - a.sec / a.par), total, slow: rows.filter((x) => x.sec > x.par * 1.5).length, fast: rows.filter((x) => x.sec <= x.par).length };
}
// Days in a row with any Finals Mode work, counted back from today (today may still be empty).
export function streakDays(stamps, now) {
  const days = new Set(stamps.filter((t) => t > 0).map(dayKey));
  let n = 0, t = now;
  if (!days.has(dayKey(t))) t -= DAY;
  while (days.has(dayKey(t))) { n++; t -= DAY; }
  return n;
}
// Seconds per question from the lap marks of a timed run: each lap starts a question, the next lap or the stop ends it.
export function lapSecs(laps, stop) {
  const list = Object.entries(laps || {}).sort((a, b) => Number(a[0]) - Number(b[0])).map(([, v]) => v).filter((v) => v && v.q && v.at);
  const out = {};
  list.forEach((l, i) => { const end = i + 1 < list.length ? list[i + 1].at : stop; if (end > l.at) out[l.q] = (out[l.q] || 0) + Math.round((end - l.at) / 1000); });
  return out;
}
// One-time catch-up for work done before minutes were tracked properly. Answers locked close together form a session;
// its length is the span between the first and last lock plus the time the first answer took (estimated).
export function backfillPlan(stamps, logged = [], gap = 100 * 60e3) {
  const ts = stamps.filter((t) => t > 0).sort((a, b) => a - b), out = [];
  for (let i = 0; i < ts.length;) {
    let j = i; while (j + 1 < ts.length && ts[j + 1] - ts[j] <= gap) j++;
    const gaps = []; for (let k = i; k < j; k++) gaps.push(ts[k + 1] - ts[k]);
    gaps.sort((a, b) => a - b);
    const lead = Math.min(45 * 60e3, Math.max(5 * 60e3, gaps.length ? gaps[Math.floor(gaps.length / 2)] : 20 * 60e3));
    const s = ts[i] - lead, e = ts[j];
    const have = logged.filter((l) => l && l.t === 'Finals Mode' && l.s >= s - 10 * 60e3 && l.s <= e + 60 * 60e3).reduce((n, l) => n + (l.m || 0), 0);
    let add = Math.round((e - s) / 60e3) - have, at = s;
    while (add >= 3) { const m = Math.min(add, 120); out.push({ s: at, m, p: 0, c: '', t: 'Finals Mode', f: 0, bf: 1 }); at += m * 60e3; add -= m; }
    i = j + 1;
  }
  return out;
}
