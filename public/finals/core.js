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

// Multiple choice: q.choices are the options and q.key the correct letter, in the case the paper prints it ((a) or (A)).
// A choice question has one scheme line, so grading a tap is ticking that line or not.
export const mcKey = (q) => (q && Array.isArray(q.choices) && typeof q.key === 'string' ? 'abcdefgh'.indexOf(q.key.toLowerCase()) : -1);
export const isMC = (q) => { const k = mcKey(q); return k >= 0 && k < q.choices.length && q.scheme.length === 1; };
export const mcLabel = (q, i) => { const c = 'abcdefgh'[i] || '?'; return q.key && q.key === q.key.toUpperCase() ? c.toUpperCase() : c; };
export const mcTicks = (q, pick) => [Number.isInteger(pick) && pick === mcKey(q)];

export function markPrompt(q) {
  return [
    'You are a strict but fair calculus examiner. I attached a photo of MY handwritten solution to a PAST practice exam question.',
    `Question (${q.marks} marks, LaTeX): ${q.q}`,
    ...(q.code ? ['Code:', q.code] : []), ...(q.choices ? q.choices.map((c, i) => `(${mcLabel(q, i)}) ${c}`) : []),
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
export const RANKS = [[0, 'Level 1'], [300, 'Level 2'], [800, 'Level 3'], [1400, 'Level 4'], [2100, 'Level 5'], [2900, 'Level 6'], [3800, 'Level 7'], [4800, 'Level 8'], [6000, 'Level 9']];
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
// Study time between two heartbeats [from, now] that counts: only the part within `allow` ms of the last touch.
export function activeMs(from, now, lastTouch, allow) {
  return Math.max(0, Math.min(now, lastTouch + allow) - from);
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

// ---------- mission report: what a finished course looks like once its exam is over ----------
export const examEnd = (f) => examAt(f) + (f.hours || 3) * 3600e3;
export const examOver = (f, now) => now >= examEnd(f);
const DAYMS = 86400e3;
// items: [{pack, recs}] for the course. runs: every filed timed run. mins: study minutes logged before the exam ended.
export function missionReport({ items, runs = [], f, mins = 0 }) {
  const end = examEnd(f), rows = [];
  for (const { pack, recs = {} } of items) for (const q of pack.questions) { const r = recs[q.id]; rows.push({ pack, q, r: r && typeof r.s === 'number' ? r : null }); }
  const worked = rows.filter((x) => x.r), got = (x) => Math.min(x.q.marks, x.r.s);
  const medals = worked.flatMap((x) => medalsOf(x.q, x.r, parSec(x.pack, x.q)).map((m) => m.id));
  const mine = runs.filter((x) => items.some((i) => i.pack.id === x.p)).sort((a, b) => (a.at || 0) - (b.at || 0));
  const pcts = mine.map((x) => Math.round(((x.score || 0) / ((items.find((i) => i.pack.id === x.p) || { pack: { total: 100 } }).pack.total || 100)) * 100));
  const stamps = [...worked.map((x) => x.r.at), ...mine.map((x) => x.at)].filter((t) => t > 0 && t <= end);
  const perDay = {};
  for (const t of stamps) perDay[dayKey(t)] = (perDay[dayKey(t)] || 0) + 1;
  const first = stamps.length ? Math.min(...stamps) : 0, last = f.date;
  const days = [];
  if (first) for (let t = Date.parse(dayKey(first) + 'T12:00:00Z'); t <= Date.parse(last + 'T12:00:00Z') && days.length < 60; t += DAYMS) { const k = new Date(t).toISOString().slice(0, 10); days.push({ key: k, n: perDay[k] || 0, exam: k === last }); }
  const best = Object.entries(perDay).sort((a, b) => b[1] - a[1])[0] || null;
  const timed = worked.filter((x) => x.r.tot > 0 || x.r.sec > 0).map((x) => ({ ...x, tot: x.r.tot || x.r.sec, par: parSec(x.pack, x.q) }));
  const full = (x) => x.r.s >= x.q.marks;
  const slowest = [...timed].sort((a, b) => b.tot - a.tot)[0] || null;
  const quick = timed.filter((x) => full(x) && x.r.sec > 0 && x.r.sec <= x.par).sort((a, b) => b.par / b.r.sec - a.par / a.r.sec)[0] || null;
  const retried = [...worked].filter((x) => (x.r.tries || 1) > 1).sort((a, b) => (b.r.tries || 1) - (a.r.tries || 1))[0] || null;
  const seen = worked.filter((x) => x.q.seen && x.q.seen.length);
  const topics = new Map();
  for (const x of rows) { const t = topics.get(x.q.topic) || { topic: x.q.topic, marks: 0, got: 0, q: 0 }; t.marks += x.q.marks; t.q++; if (x.r) t.got += got(x); topics.set(x.q.topic, t); }
  const mistTop = items.flatMap(({ pack, recs }) => mistakeLog(pack, recs, 3).map((m) => ({ ...m, pack }))).sort((a, b) => b.count - a.count)[0] || null;
  const paperSec = worked.reduce((n, x) => n + (x.r.tot || x.r.sec || 0), 0);
  const marksSecured = worked.filter((x) => qState(x.q, x.r) === 'secured').reduce((n, x) => n + x.q.marks, 0);
  const xp = xpTotal(items, mine);
  return {
    f, papers: items.length, papersDone: items.filter((i) => packStats(i.pack, i.recs).allSecured).length,
    questions: rows.length, worked: worked.length, secured: worked.filter((x) => qState(x.q, x.r) === 'secured').length,
    marks: rows.reduce((n, x) => n + x.q.marks, 0), banked: worked.reduce((n, x) => n + got(x), 0), marksSecured,
    attempts: worked.reduce((n, x) => n + (x.r.tries || 1), 0), hints: worked.reduce((n, x) => n + (x.r.h || 0), 0),
    flawless: medals.filter((m) => m === 'flawless').length, comebacks: medals.filter((m) => m === 'comeback').length, onPace: medals.filter((m) => m === 'fast').length, medals: medals.length,
    runs: { n: mine.length, pcts, best: pcts.length ? Math.max(...pcts) : 0, first: pcts[0] || 0, latest: pcts[pcts.length - 1] || 0, avg: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0, used: mine.reduce((n, x) => n + (x.used || 0), 0) },
    days, activeDays: Object.keys(perDay).length, bestDay: best ? { key: best[0], n: best[1] } : null, firstKey: first ? dayKey(first) : '',
    mins, paperSec, xp, rank: rankOf(xp),
    topics: [...topics.values()].sort((a, b) => (b.got / b.marks) - (a.got / a.marks) || b.marks - a.marks),
    slowest, quick, retried, mist: mistTop, seenWorked: seen.length, seenMost: [...seen].sort((a, b) => b.q.seen.length - a.q.seen.length)[0] || null, onPaceWorked: timed.filter((x) => x.r.sec > 0 && x.r.sec <= x.par).length, timedN: timed.filter((x) => x.r.sec > 0).length,
  };
}
// Plain sentences from a report. Only facts with data behind them are returned.
export function fieldNotes(R) {
  const out = [], qn = (x) => `Q${x.q.n} ${x.q.topic}`;
  if (R.slowest && R.slowest.tot >= 120) out.push(`Slowest question: ${qn(R.slowest)}. ${fmtSec(R.slowest.tot)} of work across ${R.slowest.r.tries || 1} attempt${(R.slowest.r.tries || 1) === 1 ? '' : 's'}.`);
  if (R.quick) out.push(`Fastest clean finish: ${qn(R.quick)}, full marks in ${fmtSec(R.quick.r.sec)} against a ${fmtSec(R.quick.par)} par.`);
  if (R.retried && (R.retried.r.tries || 1) >= 3) out.push(`Most retried: ${qn(R.retried)}, ${R.retried.r.tries} attempts, ${qState(R.retried.q, R.retried.r) === 'secured' ? 'and it ended secured' : 'still not fully secured'}.`);
  if (R.mist) out.push(`The mark line you lost most often sat in Q${R.mist.q.n} (${R.mist.q.topic}): ${R.mist.count} times.`);
  if (R.seenWorked) out.push(`${R.seenWorked} of the ${R.worked} questions you worked came straight off earlier real finals${R.seenMost ? `. The most repeated, Q${R.seenMost.q.n} (${R.seenMost.q.topic}), showed up on ${R.seenMost.q.seen.length + 1} exams` : ''}.`);
  if (R.bestDay && R.bestDay.n >= 3) out.push(`Biggest day: ${R.bestDay.n} results filed on ${new Date(R.bestDay.key + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })}.`);
  if (R.runs.n >= 2 && R.runs.latest !== R.runs.first) out.push(`Timed runs went from ${R.runs.first} to ${R.runs.latest}${R.runs.latest > R.runs.first ? '' : ' (best ' + R.runs.best + ')'}.`);
  if (R.timedN >= 5) out.push(`${R.onPaceWorked} of ${R.timedN} timed questions came in inside par.`);
  const hrs = (R.mins || R.paperSec / 60) / 60;
  if (hrs >= 1 && R.marksSecured) out.push(`About ${Math.round(R.marksSecured / hrs)} secured marks for every hour logged.`);
  if (R.worked && R.hints === 0) out.push('Not one hint opened on the final lock of any question.');
  return out;
}

// Course intel (content/finals/intel): the instructor's review weeks in the given order, each with the gap to the class
// (labs and assignments averaged over what is released), then the rest of the term weakest first.
export function intelPlan(intel) {
  if (!intel || !Array.isArray(intel.weeks)) return { review: [], rest: [] };
  const pct = (w) => { const v = [w.lab, w.asg].filter((x) => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const cls = (w) => { const v = [w.labCls, w.asgCls].filter((x) => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const row = (w) => { const you = pct(w), c = cls(w); return { ...w, you, cls: c, gap: you == null || c == null ? null : Math.round((you - c) * 10) / 10, weakLab: typeof w.lab === 'number' && typeof w.labCls === 'number' && w.lab < w.labCls }; };
  const order = intel.reviewOrder || [];
  const review = order.map((n) => intel.weeks.find((w) => w.w === n)).filter(Boolean).map(row);
  const rest = intel.weeks.filter((w) => !order.includes(w.w) && pct(w) != null).map(row).sort((a, b) => a.you - b.you || a.gap - b.gap);
  return { review, rest };
}

// Diagnosis packs (pack.diag): every question is scored on its FIRST attempt only, so redoing a miss cannot hide it.
// rec.f holds that first attempt ({ s, h, sec }); older records without it count only if they were never retried.
// Per question: solid = right first try, no hints, inside slowX x par (1 point); shaky = right but hinted or slow (0.5);
// miss = wrong (0). Areas group questions by q.area. The verdict needs every question answered.
export function firstTry(rec) {
  if (!rec || typeof rec.s !== 'number') return null;
  if (rec.f && typeof rec.f.s === 'number') return rec.f;
  return (rec.tries || 1) === 1 ? { s: rec.s, h: rec.h || 0, sec: rec.sec || 0 } : { s: 0, h: rec.h || 0, sec: rec.sec || 0 };
}
// The first-try field to save with a new result: the one already kept, or this one if it is the first. A record from before
// first tries were stored gives its own result, as long as it was never redone.
export function keepFirst(prev, now) {
  if (!prev || typeof prev.s !== 'number') return { f: now };
  if (prev.f) return { f: prev.f };
  return (prev.tries || 1) === 1 ? { f: firstTry(prev) } : {};
}
export function diagnose(pack, recs = {}) {
  const d = pack.diag || {}, ready = d.ready ?? 80, floor = d.floor ?? 60, study = d.study ?? 65, slowX = d.slowX ?? 2;
  const areas = new Map();
  let pts = 0, done = 0;
  for (const q of pack.questions) {
    const key = q.area || q.topic;
    const a = areas.get(key) || { area: key, n: 0, done: 0, solid: 0, shaky: 0, miss: 0, pts: 0, qs: [] };
    a.n++; a.qs.push(q.id);
    const f = firstTry(recs[q.id]);
    if (f) {
      a.done++; done++;
      const right = f.s >= q.marks, slow = f.sec > slowX * parSec(pack, q);
      const k = !right ? 'miss' : f.h > 0 || slow ? 'shaky' : 'solid';
      a[k]++; const p = k === 'solid' ? 1 : k === 'shaky' ? 0.5 : 0; a.pts += p; pts += p;
    }
    areas.set(key, a);
  }
  const list = [...areas.values()].map((a) => ({ ...a, pct: a.done ? Math.round((a.pts / a.done) * 100) : null }));
  for (const a of list) a.state = a.pct == null ? 'open' : a.pct < floor ? 'weak' : a.pct < ready ? 'patch' : 'ok';
  const n = pack.questions.length, pct = done ? Math.round((pts / done) * 100) : null, complete = done === n;
  const weak = list.filter((a) => a.state === 'weak'), patch = list.filter((a) => a.state === 'patch');
  let verdict = null;
  if (complete) {
    if (pct >= ready && !weak.length) verdict = { level: 'shift', title: d.shiftTitle || 'Confidence is real. Shift time.', text: d.shiftText || '' };
    else if (pct >= study) verdict = { level: 'patch', title: d.patchTitle || 'Patch the weak areas, then shift.', text: d.patchText || '' };
    else verdict = { level: 'study', title: d.studyTitle || 'Keep studying this course.', text: d.studyText || '' };
  }
  return { areas: list, pct, done, n, complete, verdict, weak, patch, ready, floor, study, slowX };
}
