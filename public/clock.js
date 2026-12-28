// The study clock: how long a session has run, what today and this week add up to, and how two devices share one clock.
// Pure functions, no page access. A running session f:
//   start, planned (0 = open-ended), title, id, course, off (ms left out), paused / hid (since when), away (ms left out that
//   he was asked about), check (when to ask next), by (the device that watches it), rev (last change, newest wins).
export const DAY = 86400e3;
export const midnight = (ms) => Math.floor((ms - 6 * 3600e3) / DAY) * DAY + 6 * 3600e3;   // Edmonton, UTC-6 all year
export const monday = (ms) => { const m = midnight(ms), dow = (new Date(m - 6 * 3600e3).getUTCDay() + 6) % 7; return m - dow * DAY; };

// Paused time, time away he left out, and the stretch since the page was hidden do not count.
export const elapsed = (f, at = Date.now()) => {
  const end = Math.min(at, f.paused || at, f.hid || at);
  return Math.max(0, end - f.start - (f.off || 0));
};
// The part of a running session that belongs to today.
export const liveToday = (f, now) => (f ? Math.min(elapsed(f, now), Math.max(0, now - midnight(now))) : 0);

// Coming back after the page was hidden: the gap is left out at once, and 2 minutes or more is asked about.
export function backFrom(f, now) {
  if (!f.hid) return f;
  const { hid, ...g } = f, gap = Math.max(0, now - hid);
  if (g.paused || gap < 15e3) return g;
  g.off = (g.off || 0) + gap;
  if (gap >= 2 * 60e3) g.away = (g.away || 0) + gap;
  return g;
}
export function togglePause(f, now) {
  if (!f.paused) return { ...f, paused: now };
  const { paused, asked, asking, ...g } = f;
  return { ...g, off: (g.off || 0) + now - paused };
}

// A session that ran past midnight is saved as one entry per day, so neither day's number is wrong.
export function splitAtMidnight(e, now) {
  const m0 = midnight(now), after = Math.floor((now - m0) / 60e3);
  if (e.s >= m0 || now - e.s > DAY || after < 5 || e.m - after < 5) return [e];
  return [{ ...e, m: e.m - after, f: 0 }, { ...e, s: m0, m: after, of: e.s }];
}

// log: saved study entries { s, m }. This week starts on Monday; `before` is last week up to the same weekday and time.
export function totals(log, now, cap = 180) {
  const day = midnight(now), wk = monday(now), out = { today: 0, week: 0, before: 0 };
  for (const e of log) {
    const m = Math.min(e.m || 0, cap);
    if (e.s >= day && e.s <= now) out.today += m;
    if (e.s >= wk && e.s <= now) out.week += m;
    else if (e.s >= wk - 7 * DAY && e.s < now - 7 * DAY) out.before += m;
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
export const hms = (ms) => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600); return `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`; };

// ---------- one clock on two devices ----------
export const isSaved = (log, start) => (log || []).some((e) => e && (e.s === start || e.of === start));
// What this device should do when the shared copy arrives. A session only disappears here once it is really saved.
//   none | adopt (show the other copy) | drop (it was finished on the other device) | push (send ours) | save (two were
//   running: keep the minutes of ours, then show the other one)
export function reconcile(local, remote, { log = [], ended = 0 } = {}) {
  const rem = remote && remote.by && remote.start !== ended && !isSaved(log, remote.start) ? remote : null;
  if (!local) return rem ? 'adopt' : 'none';
  if (isSaved(log, local.start)) return 'drop';
  if (!rem) return 'push';
  if (rem.start !== local.start) return (local.rev || 0) >= rem.rev ? 'push' : 'save';
  return rem.rev > (local.rev || 0) ? 'adopt' : 'none';
}
// The shared copy spells out every field: a merge write would otherwise keep an old pause alive.
export const share = (f) => ({ start: f.start, planned: f.planned || 0, title: String(f.title || '').slice(0, 80), id: f.id || '', course: f.course || '',
  off: f.off || 0, paused: f.paused || 0, hid: f.hid || 0, away: f.away || 0, check: f.check || 0, by: f.by || '', rev: f.rev || 0 });
export const unshare = (r) => Object.fromEntries(Object.entries(r).filter(([k, v]) => v || k === 'planned'));
