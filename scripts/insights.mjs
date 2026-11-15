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
  const lines = out.flatMap((x) => x.lines);
  const sleep = out[0].progress;
  return {
    lines,
    headline: lines[0] || `Collecting: ${Math.min(sleep.lowDays, MIN_DAYS)} of ${MIN_DAYS} short-sleep days and ${Math.min(sleep.highDays, MIN_DAYS)} of ${MIN_DAYS} full-sleep days with timed blocks so far.`,
    ready: lines.length > 0,
    groups: out,
  };
}
