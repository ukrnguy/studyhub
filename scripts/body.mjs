// The Body card: tonight's bedtime, today's sharp and slow hours, the numbers behind them, and suggestions that only speak
// up when something changed. Pure functions: no network, testable. Sources and strength of evidence are in TIPS.
//
// health  = what garmin.mjs returned ({ nights, bbPeak, hrv, hrvMs, activities })
// log     = { 'YYYY-MM-DD': { min, bed, wake, score, hr, deep, rem, awake, need, winFrom, winTo, bb, hrv, ms } }, 120 days
// Clock times are minutes past midnight; an evening bedtime after midnight is counted past 1440 so times sort in order.
import { GARMIN_LABEL, NIGHT_WINDOW, SHORT_NIGHT, TRAINING, healthFlags } from './plan.mjs';

const OFFSET = 6 * 3600e3, DAY = 86400e3;   // Alberta is on UTC-6 all year
export const TIPS = {
  finals: { evidence: 'Weak', sourceTitle: 'Stutz et al. 2019, Sports Medicine (meta-analysis)', sourceUrl: 'https://doi.org/10.1007/s40279-018-1015-0', evidenceNote: '23 studies: evening exercise did not hurt sleep, except vigorous exercise ending 1 hour or less before bed, which may delay sleep and cut sleep time. The day-before-a-final rule for long or hard sessions is a judgment call about fatigue, not a tested finding.' },
  strain: { evidence: 'Moderate', sourceTitle: 'Alavi et al. 2022, Nature Medicine', sourceUrl: 'https://doi.org/10.1038/s41591-021-01593-2', evidenceNote: 'In 2,155 people with wearables, an overnight heart rate 4 or more beats above normal two nights in a row flagged 80% of COVID-19 cases. Most alerts had other causes: hard training, alcohol, stress, poor sleep or travel. It is a nudge to go easy, not a diagnosis.' },
  easy: { evidence: 'Weak', sourceTitle: 'Manresa-Rocamora et al. 2021, IJERPH (meta-analysis)', sourceUrl: 'https://doi.org/10.3390/ijerph181910299', evidenceNote: 'Endurance athletes who eased off when morning HRV was low did slightly better than those on a fixed plan, with fewer bad responses; the fitness gain was small and not statistically significant.' },
  nap: { evidence: 'Moderate', sourceTitle: 'Dutheil et al. 2021, IJERPH (meta-analysis)', sourceUrl: 'https://doi.org/10.3390/ijerph181910212', evidenceNote: '11 studies, 381 people: a daytime nap gave a small lift to thinking afterwards (0.18) and a larger one to alertness (0.29), more when taken before 13:00. Length made no clear difference; 20 minutes is chosen here because long naps leave you groggy.' },
  regular: { evidence: 'Moderate', sourceTitle: 'Phillips et al. 2017, Scientific Reports', sourceUrl: 'https://doi.org/10.1038/s41598-017-03171-4', evidenceNote: '61 Harvard students over 30 days: more regular sleep went with higher grades, while the average length of sleep did not. Irregular sleepers also had a later body clock. Correlational, one university.' },
  caffeine: { evidence: 'Moderate', sourceTitle: 'Gardner et al. 2023, Sleep Medicine Reviews (meta-analysis)', sourceUrl: 'https://doi.org/10.1016/j.smrv.2023.101764', evidenceNote: 'Pooled studies: caffeine cut sleep by about 45 minutes. A cup of coffee (107 mg) needed about 9 hours before bed to leave sleep alone; a strong pre-workout drink about 13.' },
  hard: { evidence: 'Moderate', sourceTitle: 'Valdez 2019, Yale Journal of Biology and Medicine', sourceUrl: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6430172/', evidenceNote: 'Review: attention climbs through the morning, dips in the early afternoon and is best from late afternoon to late evening. These are averages over people, shifted here to the time you woke up.' },
};
const BED_SOURCES = [
  { t: 'Sleep need builds up: Van Dongen et al. 2003', u: 'https://doi.org/10.1093/sleep/26.2.117' },
  { t: 'Falling asleep is hardest 2 to 3 hours before your usual bedtime: Frontiers in Sleep 2023', u: 'https://doi.org/10.3389/frsle.2023.1304647' },
  { t: 'The body clock moves about half an hour a day: Eastman et al. 2005, Sleep', u: 'https://doi.org/10.1093/sleep/28.1.33' },
  { t: 'Regular sleep goes with better grades: Phillips et al. 2017', u: TIPS.regular.sourceUrl },
];
const HOURS_SOURCES = [
  { t: 'Attention across the day: Valdez 2019', u: TIPS.hard.sourceUrl },
  { t: 'Slow start after waking: Hilditch & McHill 2019', u: 'https://doi.org/10.2147/NSS.S188911' },
  { t: 'When students feel alert: Evans et al. 2017', u: 'https://doi.org/10.3389/fnhum.2017.00188' },
];

export const clockStr = (m) => { const x = ((Math.round(m / 5) * 5) % 1440 + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const hmin = (m) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h ? `${h} h${r ? ` ${String(r).padStart(2, '0')}` : ''}` : `${r} min`; };
const median = (xs) => { const a = xs.filter((x) => x != null).sort((p, q) => p - q); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; };
const night = (m) => (m == null ? null : m < 720 ? m + 1440 : m);           // 00:30 counts as 24:30
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const plus = (key, n) => new Date(Date.parse(key + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
const minutesOf = (ms) => Math.floor((((ms - OFFSET) % DAY) + DAY) % DAY / 60e3);
const midnight = (key) => Date.parse(key + 'T00:00:00Z') + OFFSET;
const weekdayOf = (key) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' });

// Every night on record up to today, newest first. The last pull wins over the log.
export function nightsOf(health, log, todayKey) {
  const by = {};
  for (const [date, d] of Object.entries(log || {})) if (d && d.min > 0) by[date] = { date, ...d };
  for (const n of (health && health.nights) || []) if (n && n.min > 0) by[n.date] = { ...(by[n.date] || {}), ...n };
  return Object.values(by).filter((n) => n.date <= todayKey).sort((a, b) => b.date.localeCompare(a.date));
}

// The time he has to be up on a day: 75 minutes before the first thing on the calendar (an hour to get going and 15 minutes
// to walk), 90 before a final. Nothing fixed before 13:00 means no limit.
const READY = 75, READY_FINAL = 90, STEP = 30;
function firstThing(day, exams) {
  const list = ((day && day.items) || []).filter((i) => i.kind === 'event' && !i.garmin && i.at && String(i.time).includes('–')).map((i) => ({ title: i.title, at: minutesOf(i.at), up: minutesOf(i.at) - READY }));
  for (const e of exams) if (day && e.date === day.key) { const [h, m] = e.start.split(':').map(Number); list.push({ title: `${e.code} final`, at: h * 60 + m, up: h * 60 + m - READY_FINAL, final: true }); }
  return list.filter((x) => x.at >= 300 && x.at < 780).sort((a, b) => a.up - b.up)[0] || null;
}

// Tonight: when to have the lights out, and why. Three things set it, in this order:
//  1. When he has to be up. An early start later in the week counts too, brought forward half an hour a day, because that is
//     about as fast as the body clock moves.
//  2. How much sleep he needs: Garmin's own estimate for the coming night, kept inside 7 to 9 hours, or 8 hours.
//  3. What his body clock allows: never more than an hour before his usual bedtime, and never later than it.
export function sleepPlan({ nights = [], days = [], exams = [], now, todayKey }) {
  if (!nights.length) return null;
  const late = minutesOf(now) < 240;               // up past midnight: the night still ahead is this one
  const eve = late ? plus(todayKey, -1) : todayKey, morning = plus(eve, 1);
  const two = nights.filter((n) => n.date > plus(todayKey, -15)).slice(0, 14);
  const usualBed = median(two.map((n) => night(n.bed))), usualWake = median(two.map((n) => n.wake));
  if (usualWake == null) return null;

  let wake = usualWake, cause = null;
  for (let k = 0; k < 7; k++) {
    const key = plus(morning, k), first = firstThing(days.find((d) => d.key === key), exams);
    if (!first) continue;
    const up = first.up + STEP * k;
    if (up < wake - 4) { wake = up; cause = { ...first, key, k }; }
  }
  const latest = nights[0];
  const garmin = latest.date === todayKey ? (late ? latest.needNow : latest.need) : latest.date === eve ? latest.need : null;
  const need = clamp(garmin || 480, 420, 540);
  // In bed longer than asleep: his usual time awake at night plus a quarter hour to drop off.
  const extra = 15 + clamp(median(two.map((n) => n.awake)) || 0, 0, 40);
  const ideal = wake + 1440 - need - extra;
  // Garmin's sleep window start, when it makes sense as an evening; otherwise his usual bedtime.
  const w = latest.winFrom == null ? null : night(((latest.winFrom % 1440) + 1440) % 1440);
  const win = w != null && w >= 1200 && w <= 1740 ? w : null;
  const ready = win != null && usualBed != null ? Math.min(win, usualBed) : win ?? usualBed;
  let bed = ideal, limit = '';
  if (usualBed != null && bed > usualBed) { bed = usualBed; limit = 'usual'; }
  if (ready != null && bed < ready - 60) { bed = ready - 60; limit = 'clock'; }
  bed = Math.round(bed / 5) * 5; wake = Math.round(wake / 5) * 5;
  const gets = Math.max(0, Math.round((wake + 1440 - bed - extra) / 5) * 5), shift = usualBed == null ? 0 : Math.round((usualBed - bed) / 5) * 5;

  const why = [];
  const name = cause && cause.title.replace(/\bLEC\b/, 'lecture').replace(/\bLAB\b/, 'lab').replace(/\bSEM\b/, 'seminar');
  if (cause && cause.k === 0) why.push(`${name} is at ${clockStr(cause.at)} tomorrow, so up by ${clockStr(wake)}.`);
  else if (cause) why.push(`${name} on ${weekdayOf(cause.key)} means up by ${clockStr(cause.up)}. Moving there half an hour a day makes tomorrow ${clockStr(wake)}.`);
  else why.push(`Up at your usual ${clockStr(wake)}.`);
  why.push(garmin ? `Garmin puts tonight's need at ${hmin(garmin)}${garmin > 540 ? ', more than one night can hold' : garmin < 420 ? '; 7 h is the floor used here' : ''}.` : 'Set for 8 hours, the middle of the range for your age.');
  if (limit === 'clock') why.push(`That gives about ${hmin(gets)}. Going any earlier rarely works: the body is most awake 2 to 3 hours before its usual bedtime.`);
  else if (shift >= 30) why.push(`That is ${hmin(shift)} before your usual ${clockStr(usualBed)}.`);
  return {
    bed: clockStr(bed), wake: clockStr(wake), dim: clockStr(bed - 60), coffee: clockStr(bed - 540), bedMin: bed, wakeMin: wake,
    need, gets, shift, limit, eve, final: !!(cause && cause.final && cause.k === 0), cause: cause ? { title: name, key: cause.key, k: cause.k } : null,
    usualBed: usualBed == null ? '' : clockStr(usualBed), usualWake: clockStr(usualWake), window: win == null ? '' : clockStr(win), why, sources: BED_SOURCES,
  };
}

// Today's hours, from the time he actually woke (Valdez 2019 describes someone asleep 23:00 to 07:00; the pattern is moved
// with the wake-up). `own` is what his timed blocks and answers say, once there are enough of them.
export function brainHours({ nights = [], todayKey, plan = null, own = null }) {
  const last = nights[0] && nights[0].date === todayKey ? nights[0] : null;
  const wake = last && last.wake != null ? last.wake : plan ? null : median(nights.slice(0, 14).map((n) => n.wake));
  const from = wake ?? median(nights.slice(0, 14).map((n) => n.wake));
  if (from == null || from > 840) return null;      // up after 14:00: the pattern would only mislead
  const end = Math.max(from + 600, plan ? plan.bedMin : from + 960), stop = end - 60;
  const spans = [
    { id: 'slow', name: 'Waking up', from, to: from + 60 },
    { id: 'good', name: 'Getting sharper', from: from + 60, to: from + 240 },
    { id: 'sharp', name: 'Sharp', from: from + 240, to: from + 420 },
    { id: 'dip', name: 'Dip', from: from + 420, to: from + 540 },
    { id: 'best', name: 'Sharpest', from: from + 540, to: Math.min(from + 900, stop) },
    { id: 'wind', name: 'Wind down', from: Math.min(from + 900, stop), to: end },
  ].map((s) => { const q = (m) => Math.round(m / 15) * 15; return { ...s, from: s.id === 'slow' ? s.from : q(s.from), to: s.to >= end ? end : q(s.to) }; }).filter((s) => s.to - s.from >= 20);
  const say = (s) => `${clockStr(s.from)} to ${clockStr(s.to)}`, get = (id) => spans.find((s) => s.id === id);
  return { spans, from, end, measured: !!(last && last.wake != null), best: get('best') ? say(get('best')) : '', dip: get('dip') ? say(get('dip')) : '', sharp: get('sharp') ? say(get('sharp')) : '', own: own || '', sources: HOURS_SOURCES };
}

// Overnight heart rate against his own normal (the median of the nights before).
export function heartOf(nights) {
  const of = (i) => { const n = nights[i]; if (!n || n.hr == null) return null; const base = nights.slice(i + 1, i + 29).map((x) => x.hr).filter((x) => x != null); return base.length < 10 ? null : { hr: n.hr, base: median(base), up: n.hr - median(base) }; };
  const a = of(0), b = nights[1] && Date.parse(nights[0].date) - Date.parse(nights[1].date) === DAY ? of(1) : null;
  return a ? { ...a, two: !!(b && a.up >= 4 && b.up >= 4) } : null;
}
// How far bed and wake times wander over the last 7 nights, in minutes: the middle five of seven, so one odd night is forgiven.
export function spreadOf(nights) {
  const w = nights.slice(0, 7).map((n) => n.wake).filter((x) => x != null).sort((a, b) => a - b);
  return w.length < 5 ? null : w[w.length - 2] - w[1];
}
// A free stretch of 40 minutes or more between 11:00 and 14:00, with 15 minutes to walk home after a class.
function napSlot(items, now, todayKey) {
  const m0 = midnight(todayKey), hi = m0 + 14 * 3600e3;
  let t = Math.max(m0 + 11 * 3600e3, now + 15 * 60e3);
  for (const i of items.filter((x) => x.at && x.end && x.kind !== 'task').sort((a, b) => a.at - b.at)) { if (i.at - t >= 40 * 60e3) break; t = Math.max(t, i.end + (i.kind === 'event' ? 15 * 60e3 : 0)); }
  return t + 40 * 60e3 <= hi ? minutesOf(Math.ceil(t / 3e5) * 3e5) : null;
}

// How many days a suggestion rests after it was first shown. It stays up for the whole of the day it appears.
const REST = { finals: 0, strain: 2, easy: 0, nap: 2, regular: 6, caffeine: 5, hard: 2 };
export const TIP_MAX = 2;
// `seen` = { id: 'YYYY-MM-DD' first day of its latest showing }. Returns the picked tips and the updated record.
export function pickTips(cands, seen = {}, todayKey) {
  const next = { ...seen };
  const ok = cands.filter((c) => { const s = seen[c.id]; return !s || s === todayKey || (Date.parse(todayKey) - Date.parse(s)) / DAY > REST[c.id]; });
  const shown = ok.filter((c) => seen[c.id] === todayKey), fresh = ok.filter((c) => seen[c.id] !== todayKey);
  const urgent = (c) => (c.id === 'finals' || c.id === 'strain' ? 0 : 1);
  const tips = [...fresh.filter((c) => !urgent(c)), ...shown, ...fresh.filter(urgent)].slice(0, TIP_MAX);
  for (const t of tips) next[t.id] = todayKey;
  return { tips: tips.map((t) => ({ ...t, ...TIPS[t.id] })), seen: next };
}

function candidates({ nights, health, flags, heart, spread, plan, hours, items, warnings, todayKey, now }) {
  const out = [], last = nights[0] && nights[0].date === todayKey ? nights[0] : null, hour = minutesOf(now) / 60;
  const soon = warnings.filter((w) => w.day >= todayKey)[0];
  if (soon) out.push({ id: 'finals', action: `${soon.day === todayKey ? 'Today' : soon.label.split(',')[0]}: ${soon.title}, think twice.`, data: soon.text });
  if (heart && heart.two) out.push({ id: 'strain', action: 'Go easy today and get to bed on time.', data: `Your heart beat ${heart.up} faster than normal last night (${heart.hr} against ${heart.base}), the second night in a row. That can be hard training, stress, alcohol, or something coming on.` });
  const training = items.find((i) => i.kind === 'event' && !i.garmin && !i.done && TRAINING.test(i.title));
  if (flags.low && training) out.push({ id: 'easy', action: `Keep today's ${training.title.split(/\s+[·-]\s+/)[0].toLowerCase()} easy, or make it a rest day.`, data: `${flags.lowBB ? `Body Battery peaked at ${flags.bb} this morning` : 'HRV status is low this morning'}, and you have ${training.title} at ${String(training.time).split('–')[0]}.` });
  if (last && last.min < SHORT_NIGHT && !last.nap && hour < 13) {
    const at = napSlot(items, now, todayKey);
    if (at != null) out.push({ id: 'nap', action: `A 20-minute nap at ${clockStr(at)} would pay off today.`, data: `You slept ${hmin(last.min)}, and that slot is free. Set an alarm: longer naps tend to leave you groggy.` });
  }
  // Hard work sitting in the dip, with sharper hours left today to do it in.
  const dip = hours && hours.spans.find((s) => s.id === 'dip'), best = hours && hours.spans.find((s) => s.id === 'best');
  if (dip && best) {
    const w = items.find((i) => i.kind === 'block' && !i.check && !i.done && i.at > now && i.end - i.at >= 45 * 60e3 && minutesOf(i.at) >= dip.from - 10 && minutesOf(i.end) <= dip.to + 20);
    const m = w && (w.end - w.at) / 60e3, m0 = midnight(todayKey), busy = items.filter((i) => i.at && i.end && i !== w && i.kind !== 'task').sort((a, b) => a.at - b.at);
    let t = m0 + best.from * 60e3; for (const i of busy) { if (i.at - t >= (m || 0) * 60e3) break; t = Math.max(t, i.end); }
    if (w && t + m * 60e3 <= m0 + Math.min(best.to, 22 * 60) * 60e3) out.push({ id: 'hard', action: `Try ${w.title.replace(/ \(part \d+ of \d+\)$/, '')} at ${clockStr(minutesOf(t))} instead of ${clockStr(minutesOf(w.at))}.`, data: `You woke at ${clockStr(hours.from)}, so ${hours.dip} is your likely dip and ${hours.best} your best stretch. That slot is free.` });
  }
  if (spread != null && spread > 90) out.push({ id: 'regular', action: `Get up within half an hour of ${plan ? plan.wake : 'the same time'} for the next few days.`, data: `Your wake-up moved by ${hmin(spread)} this past week, leaving out the odd days. A steady wake-up is what sets the body clock.` });
  if (last && last.min < 420 && plan && hour < 17) out.push({ id: 'caffeine', action: `Last coffee by ${plan.coffee} today.`, data: `You slept ${hmin(last.min)}, so coffee will be tempting. Later than that it eats into tonight, with bed at ${plan.bed}.` });
  return out;
}

export function buildHealthCard(health, { log = {}, days = [], exams = [], warnings = [], insight = null, seen = {}, now = Date.now(), todayKey } = {}) {
  if (!health) return { card: null, seen };
  const nights = nightsOf(health, log, todayKey), items = (days[0] && days[0].items) || [];
  const recent = nights.slice(0, NIGHT_WINDOW), last = nights[0] && nights[0].date === todayKey ? nights[0] : null;
  const avg = recent.length ? Math.round(recent.reduce((n, x) => n + x.min, 0) / recent.length) : null;
  const flags = healthFlags(health, todayKey), heart = heartOf(nights), spread = spreadOf(nights);
  const plan = sleepPlan({ nights, days, exams, now, todayKey });
  const hours = brainHours({ nights, todayKey, plan, own: insight && insight.hours });
  const acts = (health.activities || []).filter((a) => a.end > a.start).sort((a, b) => b.start - a.start);
  const lastAct = acts[0] ? { label: GARMIN_LABEL[acts[0].type] || 'Workout', start: acts[0].start, min: Math.round((acts[0].end - acts[0].start) / 60000), km: acts[0].km || 0 } : null;
  const wk = acts.filter((a) => a.start > midnight(todayKey) - 6 * DAY);
  const { tips, seen: next } = pickTips(candidates({ nights, health, flags, heart, spread, plan, hours, items, warnings, todayKey, now }), seen, todayKey);
  const hv = (health.hrvMs || {})[todayKey] || null;
  return { seen: next, card: {
    day: todayKey,
    sleep: { last: last ? last.min : null, avg, short: flags.short, measured: flags.measured, score: (last && last.score) || null, deep: last && last.deep != null ? last.deep : null, rem: last && last.rem != null ? last.rem : null },
    bb: typeof flags.bb === 'number' ? flags.bb : null,
    hrv: flags.hrv ? flags.hrv.charAt(0) + flags.hrv.slice(1).toLowerCase() : '',
    hrvMs: hv, heart: last && heart ? { hr: heart.hr, base: heart.base, up: heart.up } : null, spread,
    lastAct, week7: wk.length, week7min: wk.reduce((n, a) => n + Math.round((a.end - a.start) / 60000), 0),
    tonight: plan, hours,
    // The last 14 nights for the chart, oldest first; a night with no reading stays an empty column.
    nights: Array.from({ length: 14 }, (_, k) => plus(todayKey, k - 13)).map((date) => { const n = nights.find((x) => x.date === date); return n && n.bed != null && n.wake != null ? { date, bed: night(n.bed) - 1440, wake: n.wake, min: n.min } : { date }; }),
    tips, tip: tips[0] || null,          // `tip` keeps an app still on the older version working
    insight: insight ? { headline: insight.headline, lines: insight.lines, ready: insight.ready } : null,
  } };
}

// The evening push, an hour or so before bed. Only when tonight is different: a final tomorrow, short nights piling up, or a
// bedtime at least half an hour before his usual one. Never two evenings in a row, except before a final.
export function bedtimeAlert(plan, flags, now, lastDay = '') {
  if (!plan || plan.eve === lastDay) return null;
  const left = plan.bedMin - (minutesOf(now) < 720 ? minutesOf(now) + 1440 : minutesOf(now));
  if (left > 95 || left < 20) return null;
  if (!plan.final && !flags.debt && plan.shift < 30) return null;
  if (!plan.final && lastDay && lastDay >= plus(plan.eve, -1)) return null;
  return { tag: 'bedtime', title: `Lights out at ${plan.bed} tonight`, body: plan.why.slice(0, 2).join(' '),
    detail: `${plan.why.join(' ')}${flags.debt ? ` ${flags.short} of your last ${flags.measured} nights were under 6 h.` : ''}\nNothing is planned after 22:00, so the evening is already clear.` };
}
