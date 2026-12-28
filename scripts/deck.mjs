// Ascent memory deck: pure helpers (no Firestore, no fs). Card = {id, course, set, front, answer, wrong:[3], why}.
export function cardId(course, front) {
  let h = 0; for (const ch of front) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `dk-${course.replace(/ /g, '').toLowerCase()}-${h.toString(36)}`;
}

// Shared by Todoist lines and the seed test: course shape, non-empty fields, answer not among 3 distinct wrongs.
export function validCard(c) {
  if (!c || !/^[A-Z]+(?: [A-Z]+)? \d{3}$/.test(c.course)) return false;
  if (!c.set || !c.front || !c.answer || !c.why) return false;
  const w = c.wrong;
  return Array.isArray(w) && w.length === 3 && w.every((x) => typeof x === 'string' && x) && !w.includes(c.answer) && new Set(w).size === 3;
}

// One Todoist line: COURSE | SET | FRONT | ANSWER | WRONG1 | WRONG2 | WRONG3 | WHY | TAUGHT. Returns a Card or null.
function parseLine(raw, todayKey) {
  const f = raw.split('|').map((s) => s.trim());
  if (f.length < 9) return null;
  const taught = f[f.length - 1];
  const why = f.slice(7, f.length - 1).join(', ');
  const [course, set, front, answer] = f;
  const wrong = f.slice(4, 7);
  if (!/^\d{4}-\d\d-\d\d$/.test(taught) || taught > todayKey) return null;
  const card = { id: cardId(course, front), course, set, front, answer, wrong, why };
  return validCard(card) ? card : null;
}

export function parseDeck(text, todayKey) {
  const out = [];
  for (const raw of String(text || '').split('\n').slice(1)) {
    if (!raw.trim()) continue;
    const c = parseLine(raw, todayKey);
    if (c) out.push(c);
  }
  return out;
}

// A Todoist description holds about 16,000 characters, so cards spread over "StudyHub Memory Deck", "... 2", "... 3".
// Joins them in order under one header line, which parseDeck skips.
export function deckText(tasks) {
  const no = (t) => { const m = String(t.content || '').match(/^StudyHub Memory Deck(?: (\d+))? \(do not complete\)$/); return m ? Number(m[1] || 1) : 0; };
  return ['DECK', ...tasks.filter(no).sort((a, b) => no(a) - no(b)).flatMap((t) => String(t.description || '').split('\n').slice(1))].join('\n');
}

export function mergeDeck(seed, extra) {
  const seen = new Set(), out = [];
  for (const c of [...seed, ...extra]) { if (seen.has(c.id)) continue; seen.add(c.id); out.push(c); }
  return out;
}

export function buildDeck(seedJson, todoistText, todayKey) {
  const seed = JSON.parse(seedJson).map((c) => ({ id: cardId(c.course, c.front), course: c.course, set: c.set, front: c.front, answer: c.answer, wrong: c.wrong, why: c.why, ...([1, 2, 3].includes(c.tier) ? { tier: c.tier } : {}) }));
  return mergeDeck(seed, parseDeck(todoistText, todayKey));
}

// Alert for cards that arrived since the last sync. Returns null when nothing in `addedIds` is in `cards`.
export function deckAlertOf(cards, addedIds) {
  const ids = new Set(addedIds || []);
  const fresh = (cards || []).filter((c) => ids.has(c.id));
  if (!fresh.length) return null;
  const n = fresh.length;
  const pairs = [...new Set(fresh.map((c) => `${c.course} · ${c.set}`))];
  return {
    tag: 'deck',
    title: `${n} new Ascent card${n === 1 ? '' : 's'}`,
    body: pairs.slice(0, 4).join(', ') + (pairs.length > 4 ? ', …' : ''),
    detail: 'New memorization cards are in Ascent. Open it from Today and pick the course to play them.',
  };
}
