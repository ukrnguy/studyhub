// "Your data": how Vlad's own study numbers differ after short nights and low-recovery mornings.
// Pure function; correlational, so the app labels it that way and shows the day counts.
const TZ_OFF = 6 * 3600e3;
const dayOf = (ms) => new Date(ms - TZ_OFF).toISOString().slice(0, 10);
const med = (xs) => { const a = [...xs].sort((p, q) => p - q); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
export const MIN_DAYS = 5, MIN_ANSWERS = 12;

// log: { 'YYYY-MM-DD': { min, bb, hrv } }   focusLog: [{ s, m, p, f }]   quiz: { id: { at, ok } }
export function personalInsights(log = {}, focusLog = [], quiz = {}) {
  const pace = {}, answers = {};
  for (const e of focusLog || []) {
    if (!e || !e.f || !(e.p >= 15) || !(e.m > 0) || !e.s) continue;
    (pace[dayOf(e.s)] ||= []).push(Math.min(3, e.m / e.p));
  }
  for (const r of Object.values(quiz || {})) {
    if (!r || !r.at || typeof r.ok !== 'boolean') continue;
    (answers[dayOf(r.at)] ||= []).push(r.ok ? 1 : 0);
  }
  const groups = [
    { id: 'sleep', a: 'nights under 7 h', b: 'nights of 7 h or more', test: (d) => (d.min > 0 ? d.min < 420 : null) },
    { id: 'bb', a: 'Body Battery peaks under 50', b: 'peaks of 50 or more', test: (d) => (d.bb > 0 ? d.bb < 50 : null) },
  ];
  const out = [];
  for (const g of groups) {
    const split = { true: { pace: [], days: 0, ans: [] }, false: { pace: [], days: 0, ans: [] } };
    for (const [day, d] of Object.entries(log)) {
      const side = g.test(d || {});
      if (side == null) continue;
      if (pace[day]) { split[side].pace.push(med(pace[day])); split[side].days++; }
      if (answers[day]) split[side].ans.push(...answers[day]);
    }
    const lo = split.true, hi = split.false;
    const paceReady = lo.days >= MIN_DAYS && hi.days >= MIN_DAYS;
    const ansReady = lo.ans.length >= MIN_ANSWERS && hi.ans.length >= MIN_ANSWERS;
    const p = paceReady ? { low: Math.round(med(lo.pace) * 100) / 100, high: Math.round(med(hi.pace) * 100) / 100, n: [lo.days, hi.days] } : null;
    const q = ansReady ? { low: Math.round((lo.ans.reduce((x, y) => x + y, 0) / lo.ans.length) * 100), high: Math.round((hi.ans.reduce((x, y) => x + y, 0) / hi.ans.length) * 100), n: [lo.ans.length, hi.ans.length] } : null;
    const lines = [];
    if (p) {
      const diff = p.low / p.high - 1;
      lines.push(Math.abs(diff) < 0.1
        ? `After ${g.a}, your blocks took about as long as after ${g.b} (${p.low}x vs ${p.high}x the plan; ${p.n[0]} and ${p.n[1]} days).`
        : `After ${g.a}, your blocks took ${p.low}x their planned time; after ${g.b}, ${p.high}x (${p.n[0]} and ${p.n[1]} days).`);
    }
    if (q) lines.push(Math.abs(q.low - q.high) < 8
      ? `Quiz answers: ${q.low}% right after ${g.a}, ${q.high}% after ${g.b}: no clear difference (${q.n[0]} and ${q.n[1]} answers).`
      : `Quiz answers: ${q.low}% right after ${g.a}, ${q.high}% after ${g.b} (${q.n[0]} and ${q.n[1]} answers).`);
    out.push({ id: g.id, pace: p, quiz: q, lines, progress: { lowDays: lo.days, highDays: hi.days, need: MIN_DAYS } });
  }
  const more = [bedtimeLine(log, pace, answers), hoursLine(log, focusLog, quiz)];
  const lines = [...out.flatMap((x) => x.lines), ...more.filter(Boolean)];
  const sleep = out[0].progress;
  return {
    lines,
    headline: lines[0] || `Collecting: ${Math.min(sleep.lowDays, MIN_DAYS)} of ${MIN_DAYS} short-sleep days and ${Math.min(sleep.highDays, MIN_DAYS)} of ${MIN_DAYS} full-sleep days with timed blocks so far.`,
    ready: lines.length > 0,
    groups: out,
    hours: more[1],
  };
}

// Going to bed late against going to bed on time: his own median splits the nights.
function bedtimeLine(log, pace, answers) {
  const bed = (d) => (d && d.bed != null ? (d.bed < 720 ? d.bed + 1440 : d.bed) : null);
  const mid = med(Object.values(log).map(bed).filter((x) => x != null));
  if (mid == null) return '';
  const late = [], early = [];
  for (const [day, d] of Object.entries(log)) { const b = bed(d); if (b == null || !answers[day] || Math.abs(b - mid) < 15) continue; (b > mid ? late : early).push(...answers[day]); }
  if (late.length < MIN_ANSWERS || early.length < MIN_ANSWERS) return '';
  const p = (xs) => Math.round((xs.reduce((x, y) => x + y, 0) / xs.length) * 100), a = p(late), b = p(early);
  return Math.abs(a - b) < 8 ? '' : `Quiz answers: ${a}% right after your later bedtimes, ${b}% after your earlier ones (${late.length} and ${early.length} answers).`;
}

// His own best hours, counted from the time he woke: quiz answers first, pace of timed blocks as the fallback.
const PARTS = [['the first 4 hours after waking', 0, 4], ['4 to 7 hours after waking', 4, 7], ['7 to 9 hours after waking', 7, 9], ['9 hours or more after waking', 9, 17]];
function hoursLine(log, focusLog, quiz) {
  const part = (ms) => { const d = log[dayOf(ms)]; if (!d || d.wake == null) return -1; const h = ((ms - TZ_OFF) % 86400e3) / 3600e3 - d.wake / 60; return PARTS.findIndex(([, lo, hi]) => h >= lo && h < hi); };
  const right = PARTS.map(() => []), slow = PARTS.map(() => []);
  for (const r of Object.values(quiz || {})) { if (!r || !r.at || typeof r.ok !== 'boolean') continue; const k = part(r.at); if (k >= 0) right[k].push(r.ok ? 1 : 0); }
  for (const e of focusLog || []) { if (!e || !e.f || !(e.p >= 15) || !(e.m > 0) || !e.s) continue; const k = part(e.s); if (k >= 0) slow[k].push(Math.min(3, e.m / e.p)); }
  const rank = (sets, min, score, better) => { const r = sets.map((xs, k) => ({ k, n: xs.length, v: xs.length >= min ? score(xs) : null })).filter((x) => x.v != null).sort((a, b) => better * (b.v - a.v)); return r.length > 1 ? [r[0], r[r.length - 1]] : null; };
  const q = rank(right, 15, (xs) => Math.round((xs.reduce((x, y) => x + y, 0) / xs.length) * 100), 1);
  if (q && q[0].v - q[1].v >= 10) return `You answer best in ${PARTS[q[0].k][0]} (${q[0].v}% right, ${q[0].n} answers) and worst in ${PARTS[q[1].k][0]} (${q[1].v}%, ${q[1].n}).`;
  const p = rank(slow, 8, (xs) => Math.round(med(xs) * 100) / 100, -1);
  if (p && p[1].v / p[0].v >= 1.15) return `Your blocks run closest to plan in ${PARTS[p[0].k][0]} (${p[0].v}x, ${p[0].n} blocks) and longest in ${PARTS[p[1].k][0]} (${p[1].v}x, ${p[1].n}).`;
  return '';
}
