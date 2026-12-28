// What a day looks like in plain terms: the next class, the one thing to do, what is left, and where the free time is.
// Pure functions over the plan's day items ({ title, kind, id, at, end, time }), so they can be tested without a page.
const MIN = 60e3, OFFSET = 6 * 3600e3;   // Alberta time is UTC-6, as everywhere else in the app
export const isWork = (i) => i.kind === 'block' || i.kind === 'review';
export const minsOf = (i) => (i.min ? i.min : i.at && i.end ? Math.max(10, Math.round((i.end - i.at) / MIN)) : 30);

// Calendar shorthand in words: "MATH 102 LEC" is a lecture, "Check: MATH 102 lecture" is a lecture check.
export function niceName(title) {
  return String(title || '')
    .replace(/\bLEC\b/, 'lecture').replace(/\bSEM\b/, 'seminar').replace(/\bLAB\b/, 'lab')
    .replace(/^Check: (.+?) lecture$/i, '$1 lecture check').replace(/^Recap: (.+?) lecture$/i, '$1 lecture recap')
    .replace(/^Check: /, '').replace(/^Recap: /, 'Recap ').replace(/^Review: /, '').replace(' · ', ': ');
}

// Today, from now on. `event` is the class in progress or the next one, `act` the one thing to do now, `rows` everything
// else still open (including work whose slot has passed), `past` what is over.
export function dayAhead(items, now, isDone) {
  const over = (i) => (i.end || i.at || 0) <= now;
  const timed = (items || []).filter((i) => i.at);
  const event = timed.find((i) => i.kind === 'event' && !over(i)) || null;
  const work = timed.filter((i) => isWork(i) && i.id && !isDone(i));
  const missed = work.filter(over), coming = work.filter((i) => !over(i));
  let act = coming[0] || missed[0] || null;
  if (missed.length && coming.length && coming[0].at - now > 60 * MIN) act = missed[0];
  const rest = (items || []).filter((i) => i !== act && i.kind !== 'meal');
  const gone = (i) => (i.kind === 'event' ? !!i.at && over(i) : (isWork(i) || i.kind === 'task') && isDone(i));
  return { event, act, missed, left: work.length, rows: rest.filter((i) => !gone(i)), past: rest.filter(gone) };
}
// Few things left: the picture gets the room.
export const isLight = (d) => d.rows.length + (d.act ? 1 : 0) <= 2;

// One day as fixed things and the free stretches between them, 08:00 to 22:00 (today: from now).
export function dayFit(day, now, isDone, isToday) {
  const midnight = Date.parse(`${day.key}T00:00:00Z`) + OFFSET;
  const items = (day.items || []).filter((i) => i.at);
  const fixed = items.filter((i) => i.kind === 'event' || i.kind === 'exam' || i.kind === 'meal').sort((a, b) => a.at - b.at || a.end - b.end);
  const work = items.filter((i) => isWork(i) && !isDone(i)).sort((a, b) => a.at - b.at);
  const from = isToday ? Math.max(now, midnight + 8 * 60 * MIN) : midnight + 8 * 60 * MIN, to = midnight + 22 * 60 * MIN;
  const segs = [], used = new Set();
  const earlier = isToday ? work.filter((i) => (i.end || i.at) <= now) : [];
  earlier.forEach((i) => used.add(i));
  let at = from;
  const gap = (end) => {
    const inside = work.filter((i) => !used.has(i) && i.at < end); inside.forEach((i) => used.add(i));
    const start = inside.length ? Math.min(at, inside[0].at) : at, free = Math.max(0, Math.round((Math.min(end, to) - Math.max(at, from)) / MIN));
    if (inside.length || free >= 20) segs.push({ gap: true, start: Math.max(start, from), end: Math.min(end, Math.max(to, start)), free, used: inside.reduce((t, i) => t + minsOf(i), 0), items: inside });
  };
  for (const f of fixed) {
    if (isToday && (f.end || f.at) <= now) { segs.push({ item: f, past: true }); continue; }
    if (f.at > at) gap(f.at);
    segs.push({ item: f }); at = Math.max(at, f.end || f.at);
  }
  gap(Infinity);
  const gaps = segs.filter((s) => s.gap);
  return { segs, earlier, work: work.reduce((t, i) => t + minsOf(i), 0), free: gaps.reduce((t, s) => t + s.free, 0) };
}

// The next things due, soonest first, one entry per day. `todos` carry a due date (YYYY-MM-DD).
export function dueNext(todos, todayKey, n = 3) {
  const by = {};
  for (const t of todos || []) if (t.due && t.due.slice(0, 10) >= todayKey) (by[t.due.slice(0, 10)] ||= []).push(t);
  return Object.keys(by).sort().slice(0, n).map((k) => ({ key: k, days: Math.round((Date.parse(k) - Date.parse(todayKey)) / 86400e3), items: by[k] }));
}

// Footage that matches the light outside. Clips not named here are daylight.
const LIGHT = {
  dusk: ['artemis', 'turbines', 'roman', 'an124', 'pad39b', 'bombers', 'm-rollout', 'bridge'],
  night: ['crew12', 'bridge', 'build-artemis', 'm-moon', 'm-launch', 'm-stack', 'roman'],
};
export function matchLight(clips, phase) {
  const want = phase === 'night' ? 'night' : phase === 'dawn' || phase === 'dusk' ? 'dusk' : 'day';
  const dark = new Set([...LIGHT.dusk, ...LIGHT.night]);
  const fit = clips.filter((c) => (want === 'day' ? !dark.has(c.id) : LIGHT[want].includes(c.id)));
  return fit.length >= 2 ? fit : clips;   // one clip alone would never change
}
