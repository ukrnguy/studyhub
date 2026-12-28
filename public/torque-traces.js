// What Torque's workshop has collected, read from Vlad's own record. torque-room.js builds it, this file only counts.
// The shelf, the paper stack and the pennants belong to one term and start over with the next (TERM in courses.js);
// last term's binders move under the bench. Photos, hats, the cup, the rocket and the old tire stay for good.

import { COLORS, TERM, normCode } from './courses.js';
import { fmtKm } from './ascent/core.js';
import { buildProgress, inParcel, perfectToday, recordStreak, runMin, studyLog } from './render.js';

export const CUP_DAYS = 7;   // the cup is for a run this long
const TERM_START = Date.parse(`${TERM.start}T06:00:00Z`), dayMs = (k) => Date.parse(`${k}T18:00:00Z`);

// Was a month's study target reached? The app stamps it when it happens (controls.tq.won); older months are worked out
// from the record, using nothing that came after them.
export function monthWon(state, month) {
  const c = state.controls || {};
  if (((c.tq || {}).won || {})[month]) return true;
  const [y, m] = month.split('-').map(Number), end = Date.UTC(y, m, 1) + 6 * 3600e3;
  if (Number(c.buildReset) >= end) return false;
  const then = { ...state, controls: { ...c, focusLog: (c.focusLog || []).filter((e) => e && e.s < end), doneAt: Object.fromEntries(Object.entries(c.doneAt || {}).filter(([, at]) => at < end)) },
    data: { ...state.data, sessions: { items: ((state.data.sessions || {}).items || []).filter((s) => s.at < end) } } };
  return buildProgress(then, end - 1).p >= 1;
}

// The months whose hat he owns, oldest first. hatMonths: the months that have one of their own.
export function earnedHats(state, now, hatMonths) {
  const month = new Date(now - 6 * 3600e3).toISOString().slice(0, 7);
  return hatMonths.filter((m) => m <= month && monthWon(state, m)).sort();
}

// worn: the hat he has on, so its hook is empty.
export function torqueTraces(state, now, hatMonths = [], worn = '') {
  const c = state.controls || {}, inTerm = now >= TERM_START, from = inTerm ? TERM_START : 0, here = (ms) => ms >= from && ms <= now;
  const mins = { now: {}, old: {} };
  const add = (code, at, min) => { const k = normCode(code); if (!k || !(at <= now)) return; const by = here(at) ? mins.now : mins.old; by[k] = (by[k] || 0) + min; };
  for (const e of studyLog(state)) add(e.c, e.s, runMin(e));
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake) add(s.course, s.at, Math.min(s.min || 0, 120));
  const binders = (by) => Object.entries(by).filter(([, m]) => m >= 30).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([code, m]) => ({ code, color: COLORS[code] || '#a89a88', h: Math.round(m / 60 * 10) / 10 }));
  const perfect = new Set(Object.keys(c.perfect || {}).filter((k) => c.perfect[k] && here(dayMs(k)))), today = perfectToday(state, now);
  if (today.ok) perfect.add(today.key);
  const clips = new Map((state.clips || []).map((x) => [x.id, x])), got = [...new Set((c.dropLog || []).filter((d) => d && (d.k === 'clip' || d.k === 'stage') && clips.has(d.id)).sort((a, b) => (b.at || 0) - (a.at || 0)).map((d) => d.id))];
  const streak = recordStreak(state, now), old = Object.values(mins.old).reduce((a, b) => a + b, 0);
  return {
    term: inTerm ? TERM.name : 'last term',
    binders: binders(mins.now), old: binders(mins.old),
    sheets: Object.values(c.reviewed || {}).filter((ms) => ms > 0 && here(ms)).length,
    pennants: perfect.size,
    photos: got.slice(0, 6).map((id) => ({ id, title: clips.get(id).title })), clips: got.length,
    hats: earnedHats(state, now, hatMonths).filter((m) => !inParcel(state, m)).slice(-3), worn,
    cup: streak >= CUP_DAYS ? streak : 0,
    tire: Math.round((inTerm ? old : Object.values(mins.now).reduce((a, b) => a + b, 0)) / 60),   // he starts each term on a new one
    rocket: Math.max(0, ...Object.values((c.recall || {}).best || {}).map(Number).filter((v) => v > 0)),
  };
}

// What he says about a thing in his room when it is tapped: one short line, so it never folds.
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function traceLine(kind, t, x = {}) {
  const hours = (h) => `${h} h`;
  switch (kind) {
    case 'binder': return `${x.code}, ${hours(x.h)} ${t.term === 'last term' ? 'last term' : 'so far this term'}`;
    case 'old': return `${x.code} from last term, ${hours(x.h)}`;
    case 'sheets': return `${plural(t.sheets, 'topic')} reviewed, one sheet each`;
    case 'pennants': return `${plural(t.pennants, 'perfect day')}, one pennant each`;
    case 'photo': return `${x.title}, footage you won`;
    case 'hat': return `${x.name}, earned in ${x.month}`;
    case 'cup': return `Your record: ${t.cup} days in a row`;
    case 'tire': return `My last tire, worn out over ${hours(t.tire)} of your studying`;
    case 'rocket': return `Your best Ascent flight: ${fmtKm(t.rocket)}`;
    case 'box': return 'The box I came in, sent to the wrong address';
    case 'laptop': return 'The laptop I was sent to inspect, and it passed';
    case 'window': return 'Same weather as outside your window';
    default: return '';
  }
}

// The whole room in words, for a screen reader.
export function tracesLabel(t) {
  const list = [t.binders.length && plural(t.binders.length, 'course binder'), t.sheets && plural(t.sheets, 'reviewed topic'), t.pennants && plural(t.pennants, 'perfect-day pennant'), t.photos.length && plural(t.photos.length, 'photo') + ' of footage you won',
    t.hats.length && plural(t.hats.length, 'earned hat'), t.cup && `a cup for ${t.cup} days in a row`, t.tire && 'his worn-out tire', t.rocket && 'an Ascent rocket'].filter(Boolean);
  return `Torque's workshop${list.length ? `: ${list.join(', ')}` : ''}`;
}
