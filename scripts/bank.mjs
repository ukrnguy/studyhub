// Reads the lecture-check lines from Todoist, and keeps every past question, problem and key idea so old topics can come back
// without anything new being written. Pure functions; the sync does the reading and saving.
import { topicKey } from './plan.mjs';
import { courseInfo, hasCheck, normCode, slug } from '../public/courses.js';
import { guessKinds, parseKinds, SKIP_LESSON } from '../public/review.js';

const words = (x) => String(x).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
// The topic on his list that a line is about: the same text, or 70% of the words.
export function matchTopic(topics, course, text) {
  const want = topicKey(course, text), mine = topics.filter((x) => x.course === course);
  const hit = mine.find((x) => topicKey(x.course, x.topic) === want); if (hit) return hit;
  const sw = new Set(words(text));
  return mine.find((x) => { const tw = words(x.topic); return tw.filter((w) => sw.has(w)).length / Math.max(1, Math.min(sw.size, tw.length)) >= 0.7; }) || null;
}
const hash = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h.toString(36); };
const EXTRA = ['PRACTICE', 'SLIDES', 'SOURCE', 'IDEA', 'TYPE', 'METHOD', 'PROVE', 'QUESTION', 'AGAIN'];
const letter = (x) => { const s = String(x || '').toUpperCase(); return s.length === 1 ? 'ABCD'.indexOf(s) : -1; };

// One lecture per course and date. Lines: "DATE | COURSE | TOPIC | …", then one of
//   QUESTION | A | B | C | D | LETTER | EXPLANATION       (the literal word QUESTION may stand in front, as the writer does)
//   TYPE | practice+memorize | lesson | topic it builds on; another
//   METHOD | … or PROVE | …                              (same fields as a question: name the method; the harder "Prove it")
//   PRACTICE | PROBLEM | ANSWER | SOLUTION, AGAIN | (the problem before it with new numbers, same fields), IDEA | n | TITLE | BODY, SLIDES | URL, SOURCE | schedule
export function readLectures(lines, topics, { from, to }) {
  const by = {};
  for (const line of lines) {
    const f = line.split('|').map((x) => x.trim()); f[1] = normCode(f[1]);
    if (f.length < 5 || !/^\d{4}-\d\d-\d\d$/.test(f[0]) || !f[1] || !f[2] || f[0] < from || f[0] > to || (courseInfo(f[1]) && !hasCheck(f[1]))) continue;
    const id = `lc-${slug(f[1])}-${f[0]}`, t = matchTopic(topics, f[1], f[2]), k = topicKey(f[1], t ? t.topic : f[2]);
    const L = (by[id] ||= { id, code: f[1], date: f[0], topic: t ? t.topic : f[2], k, kinds: null, lesson: 'new', needs: [], qs: [], extra: [], practice: [], ideas: {}, slides: '', source: 'slides' });
    const kind = String(f[3]).toUpperCase(), typed = EXTRA.includes(kind);
    if (kind === 'TYPE') {
      const kinds = parseKinds(f[4]); L.lesson = String(f[5] || 'new').toLowerCase() || 'new';
      if (kinds.length) L.kinds = kinds; else if (SKIP_LESSON.includes(String(f[4]).toLowerCase())) L.lesson = String(f[4]).toLowerCase();
      L.needs = String(f[6] || '').split(';').map((x) => matchTopic(topics, f[1], x.trim())).filter(Boolean).map((x) => topicKey(x.course, x.topic));
    } else if (kind === 'PRACTICE') { if (f[4] && f[5] && L.practice.length < 2) L.practice.push({ id: `${id}-p${L.practice.length}`, p: f[4].slice(0, 400), a: f[5].slice(0, 200), s: f.slice(6).join(', ').slice(0, 600) }); }
    else if (kind === 'AGAIN') { const p = L.practice[L.practice.length - 1]; if (p && !p.again && f[4] && f[5]) p.again = { p: f[4].slice(0, 400), a: f[5].slice(0, 200), s: f.slice(6).join(', ').slice(0, 600) }; }
    else if (kind === 'IDEA') { if (/^[0-3]$/.test(f[4]) && f[5] && f[6]) L.ideas[f[4]] = { t: f[5].slice(0, 70), b: f.slice(6).join(', ').slice(0, 420) }; }
    else if (kind === 'SLIDES') { if (/^https:\/\/canvas\.ualberta\.ca\//.test(f[4])) L.slides = f[4]; }
    else if (kind === 'SOURCE') L.source = /schedule/i.test(f[4]) ? 'schedule' : 'slides';
    else {
      const g = typed ? f.slice(4) : f.slice(3), c = letter(g[5]);
      if (g.length < 7 || c < 0 || !g[0]) continue;
      const special = kind === 'METHOD' ? 'm' : kind === 'PROVE' ? 'pv' : '';
      const q = { id: `${id}-q${hash(g[0])}`, k, course: f[1], topic: L.topic.slice(0, 70), q: g[0], o: g.slice(1, 5), c, e: g.slice(6).join(', ') };
      if (special) { if (!L.extra.some((x) => x.id === q.id)) L.extra.push({ ...q, [special]: 1 }); }
      else if (L.qs.length < 4 && !L.qs.some((x) => x.id === q.id)) L.qs.push({ ...q, n: L.qs.length + 1 });
    }
  }
  return Object.values(by).map((L) => ({ ...L, qs: L.qs.map((q) => ({ ...q, idea: L.ideas[q.n] || null })), kinds: L.kinds || guessKinds(L.topic), labelled: !!L.kinds, skip: SKIP_LESSON.includes(L.lesson) }));
}

const KEEP = 125 * 86400e3, MAX_BYTES = 850e3;   // a term; Firestore allows about 1 MB in one document
export const emptyBank = () => ({ topics: {}, qs: {}, papers: {}, ideas: {} });
// Adds lectures to the bank. Returns the new bank and whether anything changed.
export function addToBank(old, lectures, now) {
  const b = { ...emptyBank(), ...JSON.parse(JSON.stringify(old || {})) }, before = JSON.stringify([b.topics, b.qs, b.papers, b.ideas]);
  for (const L of lectures) {
    if (L.skip || !(L.qs.length || L.practice.length)) continue;
    const was = b.topics[L.k];
    b.topics[L.k] = { course: L.code, topic: L.topic, kinds: L.labelled || !was ? L.kinds : was.kinds, at: was && was.at > L.date ? was.at : L.date, needs: L.needs.length || !was ? L.needs : was.needs };
    for (const q of [...L.qs, ...L.extra]) b.qs[q.id] = { ...q, at: L.date };
    for (const p of L.practice) b.papers[p.id] = { ...p, k: L.k, at: L.date };
    if (L.ideas[0]) b.ideas[L.k] = { 0: L.ideas[0], at: L.date };
  }
  const drop = (min) => { for (const part of ['topics', 'qs', 'papers', 'ideas']) for (const [k, v] of Object.entries(b[part])) if (v.at < min) delete b[part][k]; };
  const key = (ms) => new Date(ms).toISOString().slice(0, 10);
  let days = KEEP; drop(key(now - days));
  while (JSON.stringify(b).length > MAX_BYTES && days > 14 * 86400e3) { days -= 14 * 86400e3; drop(key(now - days)); }
  return { bank: b, changed: JSON.stringify([b.topics, b.qs, b.papers, b.ideas]) !== before };
}

// What the app needs for today's older topics and for "Prove it": only the questions that are due, never the whole bank.
export function publishFor(bank, due, proveFor = []) {
  const items = {}, papers = {}, ideas = {};
  for (const c of due) {
    for (const id of c.ids) items[id] = { ...bank.qs[id], use: 'old' };
    if (c.paper) { const { p, a, s } = bank.papers[c.paper]; papers[c.paper] = { p, a, s }; }
    for (const k of new Set([c.k, ...c.ids.map((id) => bank.qs[id].k)])) if (bank.ideas[k]) ideas[k] = bank.ideas[k];
  }
  for (const q of Object.values(bank.qs)) if (q.pv && proveFor.includes(q.k)) items[q.id] = { ...q, use: 'prove' };
  return { items: Object.values(items), papers, ideas };
}
