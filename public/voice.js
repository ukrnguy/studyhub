// What Torque says on his own: a find (two things put side by side, then one move) or a joke. Shared by the app and the sync.
// His weekly writer fills "StudyHub Torque (do not complete)" with one line each:
//   FIND | from | until | TAG | TEXT | https source or -
//   JOKE | from | until | TAG | TEXT | https source or -
// Dates are Edmonton days, both included. TAG names the kind of line ("homework timing"): "Knew that" retires the tag.
const H = 3600e3, DAY = 24 * H;
export const VOICE_MAX = 240;
export const EXTRA_TAPS = 2;        // extra lines a day he gives when tapped, so the week's stock lasts
export const JOKES_A_WEEK = 3;
export const voiceDay = (ms) => new Date(ms - 6 * H).toISOString().slice(0, 10);
const tagOf = (t) => String(t || '').trim().toLowerCase().slice(0, 40);
const idOf = (text) => { let h = 0; for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `v${h.toString(36)}`; };

// Todoist rewrites a bare address as [page title](address), and a title may hold a bar of its own.
function urlOf(field) {
  const url = (field.match(/\]\((https:\/\/[^\s]+)\)$/) || [, field])[1];
  return /^https:\/\/[^\s"'<>]+$/.test(url) ? url : '';
}

export function parseVoice(description) {
  const out = [], seen = new Set();
  for (const line of String(description || '').split('\n')) {
    const f = line.split('|').map((x) => x.trim()), kind = f[0].toLowerCase();
    if ((kind !== 'find' && kind !== 'joke') || f.length < 5) continue;
    const [, from, to, tag, text] = f;
    if (![from, to].every((d) => /^\d{4}-\d\d-\d\d$/.test(d)) || from > to || !tag || !text || text.length > VOICE_MAX) continue;
    const id = idOf(text);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, kind, from, to, tag: tagOf(tag), text, url: urlOf(f.slice(5).join('|')) });
  }
  return out;
}

// said: { id: { at, v: 'seen' | 'good' | 'knew', tag, kind } }, kept with the app's other controls.
export function retiredTags(said) {
  return new Set(Object.values(said || {}).filter((s) => s && s.v === 'knew').map((s) => tagOf(s.tag)));
}

// The next line worth saying, or null. On his own: one find a day, and at most 3 jokes a week with a day between them.
// asked: he was tapped, so he may go past that by EXTRA_TAPS lines a day. quiet: an exam day or a bad mark, so no jokes.
export function pickVoice(items, said, now, { asked = false, quiet = false } = {}) {
  const day = voiceDay(now), log = Object.values(said || {}).filter((s) => s && s.at > 0), retired = retiredTags(said);
  const fresh = (items || []).filter((i) => !(said || {})[i.id] && !retired.has(i.tag) && i.from <= day && day <= i.to && !(quiet && i.kind === 'joke'))
    .sort((a, b) => a.to.localeCompare(b.to));   // the one that expires first
  const finds = fresh.filter((i) => i.kind === 'find'), jokes = fresh.filter((i) => i.kind === 'joke');
  const today = log.filter((s) => voiceDay(s.at) === day), saidJokes = log.filter((s) => s.kind === 'joke');
  if (finds.length && !today.some((s) => s.kind === 'find')) return finds[0];
  const jokeDue = saidJokes.filter((s) => s.at > now - 7 * DAY).length < JOKES_A_WEEK && !saidJokes.some((s) => s.at > now - 44 * H);
  if (jokes.length && jokeDue && !today.some((s) => s.at > now - 3 * H)) return jokes[0];
  if (!asked || today.length >= 1 + EXTRA_TAPS) return null;
  return finds[0] || jokes[0] || null;
}
