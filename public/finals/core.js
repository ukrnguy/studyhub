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
export function nextQuestion(pack, recs = {}) {
  const by = (st) => pack.questions.filter((q) => qState(q, recs[q.id]) === st);
  const open = by('open');
  if (open.length) return open[0];
  const lost = by('lost').sort((a, b) => (b.marks - recs[b.id].s) - (a.marks - recs[a.id].s));
  return lost[0] || by('assisted').sort((a, b) => b.marks - a.marks)[0] || null;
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
