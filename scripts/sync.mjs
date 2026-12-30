// StudyHub sync job. Reads Canvas, Todoist and the calendar feed, computes grades and
// patterns, and writes hub/* documents to Firestore. Runs on GitHub Actions.
// Logs print counts only, never marks.
import fs from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { JWT } from 'google-auth-library';
import { buildWeek, buildSuggestions, calDate, dayKey, healthFlags, localHour, taskMinutes, topicKey } from './plan.mjs';
import { addToBank, matchTopic, publishFor, readLectures } from './bank.mjs';
import { WHY, dueTopics, provenOf } from '../public/review.js';
import { listMidterms, midCourses } from '../public/midterm.js';
import { coldData } from './cold.mjs';
import { midtermData } from './midterms.mjs';
import { personalInsights } from './insights.mjs';
import { courseInfo, hasCheck, labIn, lectureIn, normCode, reviewCourse, slug, TERM } from '../public/courses.js';
import { parseVoice } from '../public/voice.js';
import { comingUp, keepSnapshots, span, watchOf } from '../public/neglect.js';
import { voiceFacts, factLines, voiceHistory, saidLines } from './voice.mjs';
import { buildDeck, deckAlertOf, deckText } from './deck.mjs';
import IcalExpander from 'ical-expander';
import cronParser from 'cron-parser';
import { computeCourse, termGpa, submissionPatterns } from './grades.mjs';
import { basis, factor, finishedTasks } from './guess.mjs';
import { elapsed } from '../public/clock.js';
import { inOrder, orderDay, studiedOf, sumLeft } from '../public/order.js';
import { bedtimeAlert, buildHealthCard } from './body.mjs';
import { garminClient, pullHealth } from './garmin.mjs';

const TZ = 'Etc/GMT+6';
const MODE = process.env.SYNC_MODE || 'full';           // 'full' includes Canvas, 'light' skips it
const cfg = JSON.parse(fs.readFileSync('config/courses.json', 'utf8'));
const manualFile = JSON.parse(fs.readFileSync('config/manual.json', 'utf8'));
const agentSeed = JSON.parse(fs.readFileSync('data/agents.json', 'utf8'));

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
const now = new Date();
const stamp = now.toISOString();
const errors = [];

const exams = JSON.parse(fs.readFileSync('config/exams.json', 'utf8')).finals;
// Every push notification comes from Torque, in his voice: short, warm, direct.
function torqueSays(a) {
  const b = (a.body || '').trim(), t = (a.title || '').trim();
  switch (a.tag) {
    case 'torque': return b;
    case 'grade': return `New grade in: ${b}. Open it when you're ready, then we decide what it means.`;
    case 'check': return `${t}. ${b} Best done while it's fresh.`;
    case 'morning': return `Morning. ${t}. ${b ? b + ' ' : ''}`;
    case 'due': return `Due tomorrow: ${b}.`;
    case 'bedtime': return `${t}. ${b}`;
    case 'train-warn': return `${t}. ${b}`;
    case 'timer': return `Still on it? ${b}`;
    case 'aurora': return `${t}! ${b}`;
    default: return b ? `${t}. ${b}` : t;
  }
}
const suggestionSources = JSON.parse(fs.readFileSync('config/suggestions.json', 'utf8'));
const alerts = [];
let checkAlertQueue = [];
let planNote = '';
let calendar = [], insightNow = null;   // kept from the week step for Torque's comparisons
const internal = db.doc('internal/state');
const prev = (await internal.get()).data() || {};
const nextState = { ...prev };

// ---------- Canvas ----------
const CANVAS = 'https://canvas.ualberta.ca/api/v1';
async function canvasAll(url) {
  const out = [];
  while (url) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${process.env.CANVAS_TOKEN}` } });
    if (!r.ok) throw new Error(`Canvas HTTP ${r.status}`);
    out.push(...await r.json());
    const next = (r.headers.get('link') || '').split(',').find((l) => l.includes('rel="next"'));
    url = next ? next.slice(next.indexOf('<') + 1, next.indexOf('>')) : null;
  }
  return out;
}

async function syncCanvas(manual) {
  const list = await canvasAll(`${CANVAS}/courses?enrollment_state=active&per_page=50&include[]=total_scores`);
  const shells = {};
  for (const id of cfg.shells) {
    const c = list.find((x) => x.id === id);
    if (!c) { errors.push(`Canvas shell ${id} not found`); continue; }
    const groups = await canvasAll(`${CANVAS}/courses/${id}/assignment_groups?include[]=assignments&include[]=submission&include[]=score_statistics&per_page=50`);
    shells[id] = { current: ((c.enrollments || [])[0] || {}).computed_current_score ?? null, groups };
  }
  // Class averages are not in the Canvas gradebook; instructors mention them in announcements.
  const mentions = {};
  for (const id of cfg.shells) {
    try {
      const list = await canvasAll(`${CANVAS}/announcements?context_codes[]=course_${id}&start_date=2026-08-25&end_date=${stamp.slice(0, 10)}&per_page=50`);
      for (const a of list) {
        const text = String(a.message || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
        for (const sentence of text.split(/(?<=[.!?])\s+/)) {
          if (/\b(average|mean|median)\b/i.test(sentence) && /\d/.test(sentence) && sentence.length < 400) {
            (mentions[cfg.shellNames[id]] ||= []).push({ date: String(a.posted_at || '').slice(0, 10), title: String(a.title || '').slice(0, 80), text: sentence.trim().slice(0, 240) });
          }
        }
      }
    } catch (err) { console.log(`announcements ${id}: ${err.message}`); }
  }
  // Every graded item in date order, for the trend line under each course.
  const marksFor = (code) => {
    const out = [];
    for (const [id, shell] of Object.entries(shells)) {
      if (cfg.shellNames[id] !== code) continue;
      for (const g of shell.groups) for (const a of g.assignments || []) {
        const sub = a.submission;
        if (!sub || sub.score == null || !(a.points_possible > 0)) continue;
        const d = String(sub.graded_at || a.due_at || '').slice(0, 10);
        if (d) out.push({ d, p: Math.round((sub.score / a.points_possible) * 1000) / 10, n: String(a.name || '').trim().slice(0, 40) });
      }
    }
    return out.sort((x, y) => x.d.localeCompare(y.d)).slice(-40);
  };
  const courses = cfg.courses.map((c) => ({
    ...computeCourse(c, shells, manual, cfg),
    marks: marksFor(c.code),
    final: exams.find((e) => e.code === c.code) || null,
    classNotes: (mentions[c.code] || []).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3),
  }));
  console.log(`announcements: ${Object.values(mentions).reduce((n, m) => n + m.length, 0)} sentences mentioning a class average`);
  const gpa = termGpa(courses, cfg);
  const before = ((await db.doc('hub/grades').get()).data() || {}).courses || [];
  await db.doc('hub/grades').set({
    updatedAt: stamp, target: cfg.target, targets: cfg.targets, winter: JSON.parse(fs.readFileSync('config/winter2027.json', 'utf8')).courses, winterUnits: JSON.parse(fs.readFileSync('config/winter2027.json', 'utf8')).units || {}, termGpa: gpa.gpa, gpaNote: gpa.note, scaleNote: cfg.scaleNote, courses,
  });
  const gradedNow = [];
  for (const [id, shell] of Object.entries(shells)) for (const g of shell.groups) for (const a of g.assignments || []) {
    if (a.submission && a.submission.score != null) gradedNow.push({ key: `${id}:${a.id}`, label: `${cfg.shellNames[id]} ${a.name.trim()}`, code: cfg.shellNames[id], score: a.submission.score, points: a.points_possible });
  }
  if (Array.isArray(prev.graded)) {
    const fresh = gradedNow.filter((g) => !prev.graded.includes(g.key));
    if (fresh.length) {
      const lines = ['What was posted'];
      for (const f of fresh) lines.push(`  ${f.label}: ${f.score}${f.points > 0 ? ` of ${f.points} (${Math.round((f.score / f.points) * 1000) / 10}%)` : ''}`);
      for (const code of [...new Set(fresh.map((f) => f.code))]) {
        const c = courses.find((x) => x.code === code);
        if (!c || c.current == null) continue;
        const was = (before.find((x) => x.code === code) || {}).current;
        const mine = fresh.filter((f) => f.code === code && f.points > 0).map((f) => (f.score / f.points) * 100);
        const usual = (c.marks || []).length > mine.length ? c.marks.slice(0, -mine.length).reduce((t, m) => t + m.p, 0) / (c.marks.length - mine.length) : null;
        lines.push('', `What it means for ${code}`);
        lines.push(`  Course mark: ${typeof was === 'number' && was !== c.current ? `${was}% to ${c.current}%` : `${c.current}%, unchanged`}${c.letter ? ` (${c.curved ? 'about ' : ''}${c.letter.grade})` : ''}.`);
        if (usual != null && mine.length) lines.push(`  Against your usual: ${Math.round(Math.min(...mine))}% here, ${Math.round(usual)}% average on your earlier marks in this course.`);
        if (Array.isArray(c.needed) && c.needed.length) lines.push(`  Needed on ${c.neededOn}: ${c.needed.map((n) => `${n.grade} ${n.final}`).join(', ')}.`);
        const low = mine.length && Math.min(...mine) < 70;
        lines.push('', 'Next step', low ? '  Below 70%. Read the marker feedback on Canvas today and mark the topic it tested as an error in a Claude study session.' : (usual != null && mine.length && Math.min(...mine) < usual - 8 ? '  Lower than your usual in this course. Check the feedback for what was lost.' : '  Nothing to fix. No action needed.'));
      }
      if (typeof gpa.gpa === 'number') lines.push('', `Projected term GPA ${gpa.gpa.toFixed(2)}, target ${cfg.target}.`);
      alerts.push({ tag: 'grade', title: fresh.length === 1 ? 'New grade posted' : `${fresh.length} new grades posted`, body: fresh.slice(0, 4).map((f) => f.label).join(', '), detail: lines.join('\n') });
    }
  }
  nextState.graded = gradedNow.map((g) => g.key);
  const patterns = submissionPatterns(shells, cfg, now);
  await db.doc('hub/patterns').set({ updatedAt: stamp, ...patterns });
  console.log(`canvas: ${Object.keys(shells).length} shells, ${courses.length} courses, ${patterns.total} timed submissions`);
}

// ---------- Todoist ----------
const TD = 'https://api.todoist.com/api/v1';
async function td(path, init = {}) {
  const r = await fetch(TD + path, { ...init, headers: { Authorization: `Bearer ${process.env.TODOIST_TOKEN}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`Todoist HTTP ${r.status} ${path.split('?')[0]}`);
  return r.status === 204 ? null : r.json();
}
async function tdAll(path) {
  const out = [];
  let cursor = null;
  do {
    const j = await td(path + (path.includes('?') ? '&' : '?') + 'limit=200' + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''));
    out.push(...(j.results || j));
    cursor = j.next_cursor || null;
  } while (cursor);
  return out;
}

// This term's project and last term's: the "(do not complete)" helper tasks stay wherever they already are.
// The first one that exists is where a missing helper task gets created.
const TERM_PROJECTS = [TERM.name, 'Fall 2026'];
async function termTasks() {
  const all = await tdAll('/projects'), projects = TERM_PROJECTS.map((n) => all.find((p) => p.name === n)).filter(Boolean);
  const tasks = [];
  for (const p of projects) tasks.push(...await tdAll(`/tasks?project_id=${p.id}`));
  return { tasks, home: projects[0] || null };
}

const FEED_TITLE = 'StudyHub Feed (do not complete)';
async function syncTodoist(controls) {
  let { tasks, home } = await termTasks();

  // Feed task: agents add one comment per run, first line "STUDYHUB|<agent-id>|<ISO time>|<status>".
  let feed = tasks.find((t) => t.content === FEED_TITLE);
  const paused = Object.entries(controls.agents || {}).filter(([, v]) => v && v.paused).map(([k]) => k);
  const description = [
    'Written by the StudyHub sync job. Agents: read the PAUSED line before doing any work.',
    `PAUSED: ${paused.length ? paused.join(', ') : 'none'}`,
    `Updated: ${stamp}`,
  ].join('\n');
  if (!feed && home) {
    feed = await td('/tasks', { method: 'POST', body: JSON.stringify({ content: FEED_TITLE, description, project_id: home.id, priority: 1 }) });
  } else if (feed && !String(feed.description || '').includes(`PAUSED: ${paused.length ? paused.join(', ') : 'none'}`)) {
    await td(`/tasks/${feed.id}`, { method: 'POST', body: JSON.stringify({ description }) });
  }
  const runs = {};
  const sessions = [];
  if (feed) {
    for (const c of await tdAll(`/comments?task_id=${feed.id}`)) {
      const [head, ...rest] = String(c.content || '').split('\n');
      // Claude study sessions: "SESSION|<ISO time>|<COURSE>|<TOPIC>|<minutes>|<unaided yes/no>", then the error or "-".
      // An optional 7th field says what kind of work it was: "study" (default) or "assignment" (graded work where AI help is allowed).
      const sm = head.match(/^SESSION\|([^|]+)\|([^|]+)\|([^|]+)\|\s*(\d+)\s*\|\s*(yes|no)\s*(?:\|\s*([a-z]+))?/i);
      // Mistake bank: "MISTAKE|<ISO time>|<COURSE>|<TOPIC>|<where it came from>", then the error.
      const mm = head.match(/^MISTAKE\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]*)/i);
      if (mm && !isNaN(new Date(mm[1]))) {
        const err = rest.join(' ').trim();
        if (err && err !== '-') sessions.push({ at: new Date(mm[1]).getTime(), course: normCode(mm[2].trim().toUpperCase()) || mm[2].trim().toUpperCase(), topic: mm[3].trim().slice(0, 80), min: 0, unaided: false, err: err.slice(0, 200), mistake: true, src: mm[4].trim().slice(0, 60) });
        continue;
      }
      if (sm && !isNaN(new Date(sm[1]))) {
        const err = rest.join(' ').trim();
        sessions.push({ at: new Date(sm[1]).getTime(), course: normCode(sm[2].trim().toUpperCase()) || sm[2].trim().toUpperCase(), topic: sm[3].trim().slice(0, 80), min: Number(sm[4]), unaided: /yes/i.test(sm[5]), mode: /assign/i.test(sm[6] || '') ? 'assignment' : 'study', err: err === '-' ? '' : err.slice(0, 200) });
        continue;
      }
      const m = head.match(/^STUDYHUB\|([a-z-]+)\|([^|]+)\|([a-z]+)/i);
      if (!m) continue;
      const at = new Date(m[2]);
      if (isNaN(at)) continue;
      if (!runs[m[1]] || at > new Date(runs[m[1]].lastRun)) {
        runs[m[1]] = { lastRun: at.toISOString(), lastStatus: m[3].toLowerCase(), latest: rest.join('\n').trim().slice(0, 1500) };
      }
    }
  }
  // Light control from the app: tasks marked done there get closed here.
  const done = Array.isArray(controls.doneTasks) ? controls.doneTasks : [];
  for (const id of done) {
    if (tasks.some((t) => t.id === id)) await td(`/tasks/${id}/close`, { method: 'POST' });
  }
  if (done.length) {
    const log = [...(Array.isArray(controls.doneLog) ? controls.doneLog : []), ...done.map(() => now.getTime())].filter((ms) => now.getTime() - ms < 14 * 86400e3);
    await db.doc('controls/state').set({ doneTasks: [], doneLog: log }, { merge: true });
    tasks = tasks.filter((t) => !done.includes(t.id));
  }
  // Topic list written by the weekly check-in agent: "COURSE | TOPIC | TAUGHT | LAST | ERROR" per line.
  const topicTask = tasks.find((t) => t.content === 'StudyHub Topics (do not complete)');
  const topics = [];
  for (const line of String((topicTask && topicTask.description) || '').split('\n').slice(1)) {
    const f = line.split('|').map((x) => x.trim());
    f[0] = normCode(f[0]);
    if (f.length < 5 || !f[0]) continue;
    topics.push({ course: f[0], topic: f[1], taught: f[2], last: /^\d{4}-\d\d-\d\d$/.test(f[3]) ? f[3] : null, error: f[4] === '-' ? '' : f.slice(4).join(', ') });
  }
  // Warm-up questions: "COURSE | TOPIC | QUESTION | A | B | C | D | LETTER | EXPLANATION" per line. Only for topics already taught and reviewed.
  const quizTask = tasks.find((t) => t.content === 'StudyHub Quiz (do not complete)');
  const quiz = [];
  for (const line of String((quizTask && quizTask.description) || '').split('\n').slice(1)) {
    const f = line.split('|').map((x) => x.trim());
    f[0] = normCode(f[0]) || f[0];
    const c = 'ABCD'.indexOf(String(f[7] || '').toUpperCase());
    if (f.length < 9 || c < 0 || !f[2]) continue;
    const t = matchTopic(topics, f[0], f[1]);
    const k = t ? topicKey(t.course, t.topic) : null;
    if (!t || !(t.last || t.error || (controls.reviewed || {})[k] > 0)) continue;
    let h = 0; for (const ch of f[2]) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    quiz.push({ id: `${k}-q${h.toString(36)}`, k, course: t.course, q: f[2], o: f.slice(3, 7), c, e: f.slice(8).join(', ') });
  }
  // Lecture checks, written by the Canvas scan from that day's slides (line formats: scripts/bank.mjs). A check waits for the
  // lecture day and the two after it, then goes; its questions stay in the bank, so the topic itself comes back.
  // A Todoist description holds about 16,000 characters, so checks spread over "StudyHub Lecture Check", "... 2", "... 3".
  const lecTasks = tasks.filter((t) => /^StudyHub Lecture Check( \d+)? \(do not complete\)$/.test(t.content));
  const dayOf = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const todayK = dayOf(now.getTime()), oldest = dayOf(now.getTime() - 2 * 86400e3);
  const lecLines = lecTasks.flatMap((t) => String(t.description || '').split('\n').slice(1));
  const lectures = readLectures(lecLines, topics, { from: TERM.start, to: todayK });
  const recent = lectures.filter((L) => L.date >= oldest && L.qs.length && !L.skip);
  const ownKinds = controls.kinds || {};
  for (const L of recent) quiz.push(...L.qs.map((q, n) => ({ ...q, lc: L.id, lec: L.date, kinds: ownKinds[L.k] || L.kinds, ...(n ? {} : { rv: { practice: L.practice, ideas: L.ideas, slides: L.slides, source: L.source } }) })), ...L.extra.filter((q) => q.pv).map((q) => ({ ...q, lc: L.id, use: 'prove' })));
  const answered = controls.quiz || {}, doneAtNow = controls.doneAt || {};
  const checks = recent.map((L) => ({ id: L.id, code: L.code, date: L.date, n: L.qs.length, practice: L.practice.length, kinds: ownKinds[L.k] || L.kinds, done: !!doneAtNow[L.id] || L.qs.every((q) => answered[q.id]) }));
  // Every past question of the term is kept, and the topics due today are picked from it.
  const bankRef = db.doc('hub/bank'), added = addToBank((await bankRef.get()).data(), lectures, now.getTime());
  if (added.changed) await bankRef.set({ updatedAt: stamp, ...added.bank });
  const solved = provenOf(controls);   // a ticked review is not a right answer
  const kinds = { ...Object.fromEntries(Object.entries(added.bank.topics).map(([k, t]) => [k, t.kinds])), ...ownKinds };
  const due = dueTopics({ bank: added.bank, quiz: answered, solved, kinds, now: now.getTime(), current: lectures.filter((L) => L.date >= dayOf(now.getTime() - 4 * 86400e3)).map((L) => L.k) });
  const old = publishFor(added.bank, due.slice(0, 12), topics.map((t) => topicKey(t.course, t.topic)));
  const have = new Set(quiz.map((q) => q.id)); quiz.push(...old.items.filter((q) => !have.has(q.id)));
  const review = { bank: added.bank, due, kinds, quiz: answered, solved, banked: Object.fromEntries(Object.entries(added.bank.topics).map(([k, t]) => [k, t.at])), skip: lectures.filter((L) => L.skip).map((L) => L.id) };
  // One alert when a lecture's questions are ready. Checks can be written the day before from the posted topic,
  // so the alert waits for the lecture to end (decided in writeWeek, which has the calendar).
  const told = new Set(Array.isArray(prev.checksTold) ? prev.checksTold : []);
  checkAlertQueue = checks.filter((ck) => !ck.done && ck.date === todayK && !told.has(ck.id));
  await db.doc('hub/quiz').set({ updatedAt: stamp, items: quiz, papers: old.papers, ideas: old.ideas });
  console.log(`checks: ${checks.length} lecture checks, ${checks.filter((ck) => ck.done).length} answered`);
  console.log(`quiz: ${quiz.length} questions; bank: ${Object.keys(added.bank.topics).length} topics, ${due.length} due`);
  // Ascent memory deck: bundled seed cards plus lines from the Todoist deck tasks. Failure here never stops the sync.
  try {
    const cards = buildDeck(fs.readFileSync('config/deck-seed.json', 'utf8'), deckText(tasks), todayK);
    const known = new Set(Array.isArray(prev.deckIds) ? prev.deckIds : []);
    const added = Array.isArray(prev.deckIds) ? cards.map((c) => c.id).filter((id) => !known.has(id)) : [];
    await db.doc('hub/deck').set({ updatedAt: stamp, cards, added });
    nextState.deckIds = [...new Set([...known, ...cards.map((c) => c.id)])]; // never shrinks: a deck task that goes missing for a day must not re-announce its cards
    const deckAlert = deckAlertOf(cards, added);
    if (deckAlert) alerts.push(deckAlert);
    console.log(`deck: ${cards.length} cards, ${added.length} new`);
  } catch (err) { console.log(`deck: ${err.message}`); }
  // Timed work goes to a Todoist note so the Sunday check-in can copy it into the Topic Ledger.
  const timing = tasks.find((t) => /^StudyHub Timings/.test(t.content));
  const timed = (Array.isArray(controls.focusLog) ? controls.focusLog : []).filter((e) => e && e.m > 0 && e.s).slice(-80);
  if (timing && timed.length) {
    const day = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
    const lines = timed.map((e) => [e.c || '-', String(e.t || '').replace(/\|/g, '/').slice(0, 60), e.m, e.p || '-', day(e.s), e.f ? 'finished' : 'not finished'].join(' | '));
    const description = [`TIMINGS v1 | updated ${day(timed[timed.length - 1].s)}`, 'COURSE | TASK | MINUTES | PLANNED | DATE | FINISHED', ...lines].join('\n');
    if (description !== timing.description) { await td(`/tasks/${timing.id}`, { method: 'POST', body: JSON.stringify({ description }) }); console.log(`timings: ${lines.length} runs written`); }
  }
  tasks = tasks.filter((t) => !/\(do not complete\)/i.test(t.content));
  console.log(`topics: ${topics.length}`);
  console.log(`todoist: ${tasks.length} open tasks, ${Object.keys(runs).length} agents with feed entries`);
  // Match each session to a topic in the list (same course, most shared words) so it counts for that topic.
  const words = (x) => String(x).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  for (const se of sessions) {
    const sw = new Set(words(se.topic));
    let best = null, score = 0;
    for (const t of topics.filter((x) => x.course === se.course)) {
      const tw = words(t.topic); const hit = tw.filter((w) => sw.has(w)).length / Math.max(1, Math.min(sw.size, tw.length));
      if (hit > score) { score = hit; best = t; }
    }
    se.key = best && score >= 0.5 ? topicKey(best.course, best.topic) : null;
    se.matched = best && score >= 0.5 ? best.topic : null;
  }
  sessions.sort((x, y) => y.at - x.at);
  await db.doc('hub/sessions').set({ updatedAt: stamp, items: sessions.slice(0, 60) });
  // An unaided session with no error counts as reviewing that topic; a session with an error reopens it.
  const reviewedNow = { ...(controls.reviewed || {}) };
  const sessionErrors = {};
  for (const se of [...sessions].reverse()) {
    if (!se.key) continue;
    if (se.err) { if (!(reviewedNow[se.key] > se.at)) sessionErrors[se.key] = { err: se.err, at: se.at }; }
    else if (se.unaided && !(reviewedNow[se.key] >= se.at)) { reviewedNow[se.key] = se.at; delete sessionErrors[se.key]; }
  }
  // A missed warm-up question flags its topic until the next review of it.
  // A right answer on a later day clears it: the daily reviews bring the topic back for that.
  const answers = Object.values(controls.quiz || {}).filter((r) => r && r.k), fixedLater = (r) => answers.some((x) => x.k === r.k && x.ok && x.s !== 'ex' && dayOf(x.at) > dayOf(r.at));
  for (const r of answers) {
    if (r.ok === false && !fixedLater(r) && !(reviewedNow[r.k] > r.at) && !sessionErrors[r.k]) sessionErrors[r.k] = { err: r.s === 'cold' ? `Missed in Cold Start: ${String(r.q || '').slice(0, 90)}` : r.s === 'mid' ? `Lost marks under exam conditions${WHY[r.w] ? `: ${WHY[r.w].n.toLowerCase()}` : ''}` : `${r.l ? 'Missed after the lecture' : 'Missed a warm-up question'}: ${String(r.q || '').slice(0, 90)}`, at: r.at, soft: true, lec: !!r.l || r.s === 'mid' };
  }
  // Sessions finished without help are the only proof kept outside the app's own questions (review.js provenOf).
  const addOk = {};
  for (const se of sessions) if (se.key && !se.err && se.unaided && !((controls.revOk || {})[se.key] || []).includes(se.at)) (addOk[se.key] ||= []).push(se.at);
  if (Object.keys(addOk).length) await db.doc('controls/state').set({ revOk: Object.fromEntries(Object.entries(addOk).map(([k, l]) => [k, FieldValue.arrayUnion(...l)])) }, { merge: true });
  const addReviewed = Object.fromEntries(Object.entries(reviewedNow).filter(([k, v]) => (controls.reviewed || {})[k] !== v));
  if (Object.keys(addReviewed).length) await db.doc('controls/state').set({ reviewed: addReviewed, revLog: Object.fromEntries(Object.entries(addReviewed).map(([k, at]) => [k, FieldValue.arrayUnion(at)])) }, { merge: true });
  // "Not an issue": an error he dismissed in the app stays cleared for as long as its text does not change.
  const same = (x, y) => { const p = String(x).replace(/…$/, '').trim(), q = String(y).replace(/…$/, '').trim(); return p && q && (p.startsWith(q) || q.startsWith(p)); };
  const dismissedNow = (k, text) => { const d = (controls.dismissed || {})[k]; return d && same(d.err, text); };
  for (const k of Object.keys(sessionErrors)) if (dismissedNow(k, sessionErrors[k].err)) delete sessionErrors[k];
  for (const t of topics) if (t.error && dismissedNow(topicKey(t.course, t.topic), t.error)) t.error = '';
  for (const t of topics) { const e = sessionErrors[topicKey(t.course, t.topic)]; if (e && !(e.soft && t.error && !/^fixed/i.test(t.error))) t.error = e.err; }
  console.log(`sessions: ${sessions.length} logged, ${sessions.filter((x) => x.key).length} matched to a topic`);
  // Worked on with Claude's help (an assignment, or a session not finished unaided): the topic was exercised, so its
  // review moves back, but it still needs one done without help. Shown in the app as its own colour.
  const practiced = {};
  for (const se of sessions) if (se.key && !se.err && (!se.unaided || se.mode === 'assignment') && !(reviewedNow[se.key] >= se.at)) practiced[se.key] = Math.max(practiced[se.key] || 0, se.at);
  const lectureMiss = Object.fromEntries(Object.entries(sessionErrors).filter(([, e]) => e.lec).map(([k, e]) => [k, e.at]));
  return { tasks, runs, paused, topics, checks, review, lectureMiss, practiced, reviewed: Object.fromEntries(Object.entries(reviewedNow).filter(([k]) => !sessionErrors[k])) };
}

// ---------- Agents ----------
async function writeAgents(runs, paused) {
  const agents = agentSeed.agents.map((a) => {
    const run = runs[a.id] && new Date(runs[a.id].lastRun) > new Date(a.lastRun || 0) ? runs[a.id] : a;
    const isPaused = !a.enabled || paused.includes(a.id);
    let nextRun = null;
    if (a.enabled) {
      try { nextRun = cronParser.parseExpression(a.cron, { tz: a.tz, currentDate: now }).next().toDate().toISOString(); } catch { /* bad cron */ }
    }
    return {
      id: a.id, name: a.name, controllable: !!a.controllable, paused: isPaused,
      status: isPaused ? 'paused' : (run.lastStatus || 'unknown'),
      lastRun: run.lastRun || null, nextRun, latest: run.latest || '',
    };
  });
  await db.doc('hub/agents').set({ updatedAt: stamp, agents });
}

// ---------- Calendar + week plan + suggestions ----------
async function writeWeek(tasks, topics, reviewedNow, checks = [], lectureMiss = {}, practiced = {}, review = {}) {
  const r = await fetch(process.env.CALENDAR_ICS_URL);
  if (!r.ok) throw new Error(`Calendar HTTP ${r.status}`);
  const expander = new IcalExpander({ ics: await r.text(), maxIterations: 5000 });
  const { events, occurrences } = expander.between(new Date(now.getTime() - 8 * 86400e3), new Date(now.getTime() + 46 * 86400e3));
  const allCal = [
    ...events.map((e) => ({ start: calDate(e.startDate), end: calDate(e.endDate), title: e.summary, allDay: e.startDate.isDate, where: e.location || '' })),
    ...occurrences.map((o) => ({ start: calDate(o.startDate), end: calDate(o.endDate), title: o.item.summary, allDay: o.startDate.isDate, where: o.item.location || '' })),
  ].sort((a, b) => a.start - b.start || a.end - b.end || String(a.title).localeCompare(String(b.title)));   // the feed's own order changes from one read to the next
  calendar = allCal;
  // The plan reads from 12 h ago on; labs of the past 8 days are passed on their own, for their post-lab work.
  const calItems = allCal.filter((it) => it.end.getTime() >= now.getTime() - 12 * 3600e3);
  const pastLabs = allCal.filter((it) => it.end.getTime() < now.getTime() - 12 * 3600e3 && (courseInfo(labIn(it.title)) || {}).postlab);
  // Lecture-check alert: only once that course's lecture today has ended (or when it has no lecture on the calendar).
  const lecEnded = (ck) => {
    const lec = calItems.filter((it) => !it.allDay && dayKey(it.start) === ck.date && lectureIn(it.title) === ck.code);
    return !lec.length || lec.some((it) => it.end.getTime() <= now.getTime());
  };
  const ready = checkAlertQueue.filter(lecEnded);
  if (ready.length) {
    alerts.push({ tag: 'check', title: ready.length === 1 ? `Lecture check ready: ${ready[0].code}` : `${ready.length} lecture checks ready`, body: `${ready.reduce((n, ck) => n + ck.n, 0)} questions on today's lecture${ready.length === 1 ? '' : 's'}. All of a day's reviews stay within 20 minutes.`, detail: `Questions on today's ${ready.map((ck) => ck.code).join(' and ')} lecture${ready.length === 1 ? '' : 's'} are in the app, on today's plan.\n\nMultiple choice, the answer shows after each one, no retries. A miss puts that topic in a short review block tomorrow. Unanswered checks disappear after two days.` });
    nextState.checksTold = [...(Array.isArray(prev.checksTold) ? prev.checksTold : []), ...ready.map((ck) => ck.id)].slice(-60);
  }
  const grades = (await db.doc('hub/grades').get()).data() || { courses: [] };
  const patterns = (await db.doc('hub/patterns').get()).data() || {};
  // Time guesses: learned from whole finished to-dos, recomputed from the full log each time. The plain guess of every open
  // to-do is remembered, because its "Minutes:" line is out of reach once it is closed.
  const openNow = new Set(tasks.map((t) => t.id)), studied = new Set((Array.isArray(controls.focusLog) ? controls.focusLog : []).map((e) => e && e.i));
  const guesses = Object.fromEntries([...Object.entries(prev.guesses || {}).filter(([id]) => studied.has(id)), ...tasks.map((t) => [t.id, taskMinutes(t)])]);
  nextState.guesses = guesses;
  const finished = finishedTasks(controls.focusLog, openNow, guesses);
  const learned = { factor: (title, code) => factor(finished, title, code), basis: (title, code) => basis(finished, title, code) };
  // Minutes logged per to-do: by task id when the run carries one, else by title (parts of one task share it).
  const logged = {};
  const base = (x) => String(x || '').replace(/ \(part \d+ of \d+\)$/, '').slice(0, 60).toLowerCase();
  for (const e of (Array.isArray(controls.focusLog) ? controls.focusLog : [])) {
    if (!e || !(e.m > 0)) continue;
    const t = tasks.find((x) => x.id === e.i) || tasks.find((x) => base(x.content) === base(e.t));
    if (t) logged[t.id] = (logged[t.id] || 0) + Math.min(e.m, 180);
    else if (/^pl-/.test(e.i || '')) logged[e.i] = (logged[e.i] || 0) + Math.min(e.m, 180);   // post-labs live only in the app
  }
  // Midterm mode: what is coming, its topics and stored questions for the app, and one alert when a run-up starts.
  const { bank, ...rv0 } = review;
  const mid = !bank ? { plan: {}, state: {}, alerts: [] } : midtermData({   // no bank: Todoist could not be read this time
     calItems: allCal, tasks, controls, topics, bank, kinds: rv0.kinds, solved: rv0.solved, grades, prev, now: now.getTime(), codes: midCourses().filter((c) => (grades.winter || []).includes(c)) });
  Object.assign(nextState, mid.state); alerts.push(...mid.alerts);
  const midNow = JSON.stringify(mid.doc), midWas = (await db.doc('hub/midterm').get()).data() || {};
  if (mid.doc && midNow !== midWas.json) await db.doc('hub/midterm').set({ updatedAt: stamp, json: midNow });
  console.log(`midterms: ${(mid.plan.list || []).length} ahead`);
  // Cold Start: this week's closed-book set (hub/cold) and the weeks the planner should place.
  let cold = { doc: { id: '', set: [] }, plan: {}, state: prev.cold || {} };
  try { cold = coldData({ now: now.getTime(), calItems: allCal, controls, bank, mids: listMidterms(mid.doc ? mid.doc.auto : prev.midterms, controls.mt), exams, prev }); } catch (err) { console.log(`cold start: ${err.message}`); }   // never stops the week plan
  nextState.cold = cold.state;
  const coldNow = JSON.stringify(cold.doc), coldWas = (await db.doc('hub/cold').get()).data() || {};
  if (coldNow !== coldWas.json) await db.doc('hub/cold').set({ updatedAt: stamp, json: coldNow });
  console.log(`cold start: ${cold.doc.id || 'none open'}, ${cold.doc.set.length} problems`);
  // The day in order, unless he switched back to set times. What he studied today and yesterday shapes what is left for today.
  const order = inOrder(controls), claude = ((await db.doc('hub/sessions').get()).data() || {}).items || [];
  const put = { ...studiedOf([...(Array.isArray(controls.focusLog) ? controls.focusLog : []), ...claude.filter((s) => !s.mistake).map((s) => ({ s: s.at, m: s.min || 0 }))], now.getTime()), planned: (prev.plannedMin || {})[dayKey(new Date(now.getTime() - 86400e3))] || 0 };
  // The week's commitment: Saturday to Friday, so the weekend works ahead on the coming week.
  // Friday from 20:00 locks the next one (the weekly check-in runs just before).
  const local = new Date(now.getTime() - 6 * 3600e3), dow = (local.getUTCDay() + 1) % 7;
  const mondayKey = (offset) => new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow + offset)).toISOString().slice(0, 10);
  const thisMon = mondayKey(0), nextMon = mondayKey(7);
  let commit = prev.commit && prev.commit.week === thisMon ? prev.commit : (prev.nextCommit && prev.nextCommit.week === thisMon ? prev.nextCommit : null);
  let nextCommit = prev.nextCommit && prev.nextCommit.week === nextMon ? prev.nextCommit : null;
  const lockFrom = (plan, from, to) => {
    const items = [], seen = new Set();
    for (const d of plan.days.filter((x) => x.key >= from && x.key <= to)) for (const i of d.items) {
      if (!i.id || i.recap || /^nb-/.test(i.id) || !(i.kind === 'block' || i.kind === 'review')) continue;
      const kind = i.kind === 'review' ? 'review' : 'task', id = i.task || i.id;   // a split to-do counts once, as the whole to-do
      if (seen.has(id)) continue; seen.add(id);
      items.push({ id, kind, title: i.kind === 'review' ? `Review block: ${reviewCourse(i.title) || 'mixed'}` : String(i.title).replace(/ \(part \d+ of \d+\)$/, '') });
    }
    return items;
  };
  const sunday = (start) => new Date(Date.parse(start + 'T12:00:00Z') + 6 * 86400e3).toISOString().slice(0, 10);
  let week = buildWeek({ now, calItems, pastLabs, tasks, grades, exams, topics, reviewed: reviewedNow || controls.reviewed || {}, learned, logged, commit, opens: controls.opensOn || {}, checks: checks.map((c) => ({ ...c })), lectureMiss, practiced, review, doneIds: Object.keys(controls.doneAt || {}), attend: controls.attend || {}, health, neglect: controls.neglect || {}, midterms: mid.plan, cold: cold.plan, order, studied: put });
  if (!commit) { commit = { week: thisMon, end: sunday(thisMon), lockedAt: now.getTime(), items: lockFrom(week, week.days[0].key, sunday(thisMon)) }; }
  if (dow === 6 && local.getUTCHours() >= 20 && !nextCommit) nextCommit = { week: nextMon, end: sunday(nextMon), lockedAt: now.getTime(), items: lockFrom(week, nextMon, sunday(nextMon)) };
  week = buildWeek({ now, calItems, pastLabs, tasks, grades, exams, topics, reviewed: reviewedNow || controls.reviewed || {}, learned, logged, commit, opens: controls.opensOn || {}, checks: checks.map((c) => ({ ...c })), lectureMiss, practiced, review, doneIds: Object.keys(controls.doneAt || {}), attend: controls.attend || {}, health, neglect: controls.neglect || {}, midterms: mid.plan, cold: cold.plan, order, studied: put });
  // Done: a committed to-do no longer open in Todoist, or a committed review reviewed after the lock.
  const open = new Set(tasks.map((t) => t.id)), rv = reviewedNow || controls.reviewed || {};
  // Reviews are counted, not matched by topic: the planner may swap which topic a review block covers.
  const opensOf = (id) => (controls.opensOn || {})[id] || (String((tasks.find((t) => t.id === id) || {}).description || '').match(/Opens:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
  const mark = (c) => {
    if (!c) return c;
    // Work that only opens after the week ends drops out of that week's commitment.
    c = { ...c, items: c.items.filter((x) => !(x.kind === 'task' && opensOf(x.id) > c.end)) };
    const from = Date.parse(c.week + 'T06:00:00Z');
    let n = Object.values(rv).filter((ms) => ms >= from && ms < from + 7 * 86400e3).length;
    return { ...c, items: c.items.map((x) => ({ ...x, done: x.kind === 'task' ? !open.has(x.id) : n-- > 0 })) };
  };
  commit = mark(commit); nextCommit = mark(nextCommit);
  nextState.commit = commit; nextState.nextCommit = nextCommit;
  week.commit = commit; week.nextCommit = nextCommit;
  console.log(`commit: week ${commit.week}, ${commit.items.filter((x) => x.done).length} of ${commit.items.length} done${nextCommit ? `; next week locked, ${nextCommit.items.length} items` : ''}; horizon ${week.days.length} days, ${week.todos.length} to-dos, ${week.days.flatMap((d) => d.items).filter((i) => i.recap).length} recaps`);
  // How many blocks each day was given, so the app can tell a rest day from a skipped one.
  const planned = { ...(prev.planned || {}) };
  const todayKey = week.days && week.days[0] ? week.days[0].key : null;
  if (todayKey) planned[todayKey] = Math.max(planned[todayKey] || 0, week.days[0].items.filter((i) => i.kind === 'block' || i.kind === 'review').length);
  for (const k of Object.keys(planned).sort().slice(0, -60)) delete planned[k];
  nextState.planned = planned;
  // Planned minutes per day, kept the same way: the month's mission target is the plan's own hours.
  const plannedMin = { ...(prev.plannedMin || {}) };
  if (todayKey) plannedMin[todayKey] = Math.max(plannedMin[todayKey] || 0, week.days[0].plannedMin || 0);
  for (const k of Object.keys(plannedMin).sort().slice(0, -60)) delete plannedMin[k];
  nextState.plannedMin = plannedMin;
  // For Torque's neglected-course warning: each day's plan is remembered, and the one from a week ago goes to the app.
  nextState.planSnaps = keepSnapshots(prev.planSnaps || {}, week.days);
  week.watch = watchOf(nextState.planSnaps, comingUp({ now: now.getTime(), tasks, calItems, exams, midterms: mid.plan.list }), now.getTime());
  await db.doc('hub/week').set({ updatedAt: stamp, ...week, plannedByDay: planned, plannedMinByDay: plannedMin });
  // At-a-glance health for Today (owner-only like every hub doc).
  const insight = personalInsights(nextState.healthLog || {}, controls.focusLog || [], controls.quiz || {});
  insightNow = insight;
  const body = buildHealthCard(health, { log: nextState.healthLog || prev.healthLog || {}, days: week.days, exams, warnings: week.trainingWarnings || [], insight, seen: prev.bodyTips || {}, now: now.getTime(), todayKey: week.days[0].key });
  nextState.bodyTips = body.seen;
  if (body.card) await db.doc('hub/health').set({ updatedAt: stamp, at: health.at, ...body.card });
  console.log(`insights: ${insight.ready ? insight.lines.length + ' lines' : 'collecting'}; training warnings: ${(week.trainingWarnings || []).length}`);
  // Heads-up once per workout that lands badly before a final (within the next 3 days).
  const seen = { ...(prev.warnSeen || {}) };
  for (const w of (week.trainingWarnings || []).filter((x) => x.day <= week.days[Math.min(3, week.days.length - 1)].key && !seen[x.key])) {
    alerts.push({ tag: 'train-warn', title: `Heads-up: ${w.title}`, body: w.text, detail: `${w.label}, ${w.time}: ${w.title}\n\n${w.text}\n\nThis is a suggestion only. The planner does not move or block workouts you put in your calendar.` });
    seen[w.key] = now.getTime();
  }
  for (const k of Object.keys(seen)) if (now.getTime() - seen[k] > 21 * 86400e3) delete seen[k];
  nextState.warnSeen = seen;
  // Bedtime push, about an hour before the lights go out, and only when tonight is different (body.mjs).
  const bedPush = bedtimeAlert(body.card && body.card.tonight, healthFlags(health, week.days[0].key), now.getTime(), prev.bedDay || '');
  if (bedPush) { alerts.push(bedPush); nextState.bedDay = body.card.tonight.eve; }
  const items = buildSuggestions({ grades, patterns, week, sources: suggestionSources, order });
  await db.doc('hub/suggestions').set({ updatedAt: stamp, items });

  try { nextState.planCalendarId = await mirrorPlan(week, order); planNote = ''; } catch (err) { planNote = err.message; console.log(`plan calendar: ${err.message}`); }

  // Morning plan, once a day between 7 and 11.
  const hour = localHour(now);
  if (hour >= 7 && hour < 11 && prev.morningDay !== dayKey(now)) {
    const mine = week.days[0].items.filter((i) => i.kind === 'block' || i.kind === 'review');
    const due = week.days[0].items.filter((i) => i.kind === 'task');
    if (mine.length || due.length) {
      const mins = week.days[0].plannedMin || 0;
      if (order) {
        const list = orderDay(week.days[0], { now: now.getTime(), isDone: (i) => i.id && ((controls.doneAt || {})[i.id] || (controls.reviewed || {})[i.id]) });
        alerts.push({ tag: 'morning', title: list.length ? `Today: ${span(sumLeft(list))} of study` : `Today: ${due.length} due`,
          body: [list[0] ? `First: ${list[0].title}, ${span(list[0].left)}${list[0].why ? ` (${list[0].why})` : ''}` : '', due.length ? `Due today: ${due.map((d) => d.title).slice(0, 3).join(', ')}` : ''].filter(Boolean).join('. '),
          detail: [...(list.length ? ['In this order, whenever you like:', ...list.map((i) => `- ${i.title}, ${span(i.left)}${i.why ? ` (${i.why})` : ''}`)] : []), ...(due.length ? ['', 'Due today:', ...due.map((d) => `  ${d.title}`)] : [])].join('\n') });
      } else alerts.push({ tag: 'morning', title: `Today: ${mine.length} block${mine.length === 1 ? '' : 's'}, ${Math.floor(mins / 60)} h ${mins % 60} min${week.days[0].freeAfter ? `, free after ${week.days[0].freeAfter}` : ''}`,
        body: [mine[0] ? `First: ${mine[0].time.split('–')[0]} ${mine[0].title}` : '', due.length ? `Due today: ${due.map((d) => d.title).slice(0, 3).join(', ')}` : ''].filter(Boolean).join('. '),
        detail: [...mine.map((i) => `${i.time}  ${i.title}${i.sub ? `\n      ${i.sub}` : ''}`), ...(due.length ? ['', 'Due today:', ...due.map((d) => `  ${d.title}`)] : [])].join('\n') });
    }
    nextState.morningDay = dayKey(now);
  }

  // Evening digest of what is due tomorrow, once a day.
  const today = dayKey(now);
  if (localHour(now) >= 17 && prev.digestDay !== today && week.days[1]) {
    const due = week.days[1].items.filter((i) => i.kind === 'task');
    if (due.length) {
      const left = week.days.slice(0, 2).flatMap((d) => d.items).filter((i) => i.kind === 'block');
      alerts.push({ tag: 'due', title: `Due tomorrow: ${due.length}`, body: due.slice(0, 4).map((d) => d.title).join(', '),
        detail: [...due.map((d) => `${d.time || ''}  ${d.title}`), '', left.length ? `${order ? 'Work' : 'Blocks'} still planned before then: ${left.map((i) => (order ? i.title : `${i.time} ${i.title}`)).join('; ')}.` : 'No work blocks are planned before these are due. If any is unfinished, it needs time tonight or tomorrow morning.'].join('\n') });
    }
    nextState.digestDay = today;
  }
  console.log(`reviews: ${week.days.flatMap((d) => d.items).filter((i) => i.kind === 'review').length} planned, ${week.days.flatMap((d) => d.items).filter((i) => i.kind === 'review' && i.id).length} with a topic; calendar review events: ${week.days.flatMap((d) => d.items).filter((i) => i.kind === 'event' && /(mixed set|warm-up|review|study block|retrieval)/i.test(i.title)).length}`);
  console.log(`week: ${calItems.length} calendar items, ${week.planned} blocks planned, ${week.unplaced.length} unplaced, ${week.overdue.length} overdue, ${items.length} suggestions`);
}

// ---------- Mirror planned blocks into a separate Google calendar ----------
// The job owns a calendar called "StudyHub plan" and shares it read-only with the owner.
// It never touches the owner's own calendar. Failure here does not fail the sync.
// With the day in order it holds one all-day entry a day (the amount, and the list in order) instead of blocks at set times.
async function mirrorPlan(week, order) {
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const auth = new JWT({ email: sa.client_email, key: sa.private_key, scopes: ['https://www.googleapis.com/auth/calendar'] });
  const api = async (path, init = {}) => {
    const { token } = await auth.getAccessToken();
    const r = await fetch('https://www.googleapis.com/calendar/v3' + path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    if (!r.ok) throw new Error(`Google Calendar HTTP ${r.status} ${(await r.text()).slice(0, 160).replace(/\s+/g, ' ')}`);
    return r.status === 204 ? null : r.json();
  };
  let id = prev.planCalendarId;
  if (!id) {
    const cal = await api('/calendars', { method: 'POST', body: JSON.stringify({ summary: cfg.planCalendar.name, timeZone: 'America/Edmonton' }) });
    id = cal.id;
    await api(`/calendars/${encodeURIComponent(id)}/acl?sendNotifications=false`, { method: 'POST', body: JSON.stringify({ role: 'reader', scope: { type: 'user', value: cfg.planCalendar.shareWith } }) });
    nextState.planCalendarId = id;
  }
  const want = new Map();
  const isDone = (i) => i.id && ((controls.doneTasks || []).includes(i.id) || (controls.reviewed || {})[i.id] > 0 || (controls.doneAt || {})[i.id]);
  if (order) for (const d of week.days) {
    const list = orderDay(d, { now: now.getTime(), isDone });
    if (!list.length) continue;
    const next = new Date(Date.parse(`${d.key}T12:00:00Z`) + 86400e3).toISOString().slice(0, 10), summary = `Study: ${span(sumLeft(list))}`;
    const description = `${list.map((i, n) => `${n + 1}. ${i.title}, ${span(i.left)}${i.why ? ` (${i.why})` : ''}`).join('\n')}\n\nIn this order, whenever you like. Planned by StudyHub. Changes there, not here.`;
    want.set(`${summary}|${d.key}|${next}|${description}`, { summary, description, start: { date: d.key }, end: { date: next }, transparency: 'transparent', colorId: '2' });
  }
  else for (const d of week.days) for (const i of d.items) {
    if ((i.kind !== 'block' && i.kind !== 'review') || !i.end) continue;
    if (isDone(i)) continue;
    const start = new Date(i.at).toISOString(), end = new Date(i.end).toISOString();
    want.set(`${i.title}|${start}|${end}`, { summary: i.title, description: `${i.sub || ''}\nPlanned by StudyHub. Changes there, not here.`, start: { dateTime: start }, end: { dateTime: end }, colorId: i.kind === 'review' ? '3' : '2' });
  }
  const from = new Date(now.getTime() - 86400e3).toISOString();
  const have = (await api(`/calendars/${encodeURIComponent(id)}/events?singleEvents=true&maxResults=250&timeMin=${encodeURIComponent(from)}`)).items || [];
  let added = 0, removed = 0;
  for (const e of have) {
    const key = e.start.date ? `${e.summary}|${e.start.date}|${e.end.date}|${e.description || ''}` : `${e.summary}|${new Date(e.start.dateTime).toISOString()}|${new Date(e.end.dateTime).toISOString()}`;
    if (want.has(key)) want.delete(key);
    else if ((e.end.date ? Date.parse(`${e.end.date}T00:00:00-06:00`) : Date.parse(e.end.dateTime)) > now.getTime()) { await api(`/calendars/${encodeURIComponent(id)}/events/${e.id}`, { method: 'DELETE' }); removed++; }
  }
  for (const body of want.values()) { await api(`/calendars/${encodeURIComponent(id)}/events`, { method: 'POST', body: JSON.stringify(body) }); added++; }
  console.log(`plan calendar: ${added} added, ${removed} removed, id ${id}`);
  return id;
}

// ---------- Push alerts ----------
async function sendAlerts(runs) {
  if (process.env.TEST_ALERT === 'true') alerts.push({ tag: 'test', title: 'StudyHub test alert', body: 'If you can read this, alerts work on this device.' });
  for (const [id, run] of Object.entries(runs || {})) {
    if (run.lastStatus === 'failed' && (prev.failedSeen || {})[id] !== run.lastRun) {
      alerts.push({ tag: 'agent-' + id, title: 'An agent run failed', body: `${id}: ${run.latest.slice(0, 120)}`, detail: String(run.latest || '') });
      nextState.failedSeen = { ...(nextState.failedSeen || {}), [id]: run.lastRun };
    }
  }
  // Keep the last 40 alerts so the app can show them as a list with details.
  if (alerts.length) {
    const old = ((await db.doc('hub/alerts').get()).data() || {}).items || [];
    const at = Date.now();
    await db.doc('hub/alerts').set({ updatedAt: stamp, items: [...alerts.map((a) => ({ at, tag: a.tag, title: a.title, body: a.body || '', detail: a.detail || '' })), ...old].slice(0, 40) });
  }
  const snap = await db.collection('devices').get();
  const tokens = snap.docs.map((d) => d.id);
  let sent = 0;
  if (alerts.length && tokens.length) {
    for (const a of alerts) {
      const res = await getMessaging().sendEachForMulticast({ tokens, data: { title: 'Torque', body: torqueSays(a), tag: a.tag }, webpush: { headers: { Urgency: 'high', TTL: '86400' } } });
      sent += res.successCount;
      res.responses.forEach((x, i) => {
        if (!x.success && /not-registered|invalid-argument|invalid-registration/.test((x.error && x.error.code) || '')) db.doc(`devices/${tokens[i]}`).delete();
      });
    }
  }
  console.log(`alerts: ${alerts.length} to send, ${tokens.length} devices, ${sent} delivered`);
}

// ---------- run ----------
const step = async (name, fn) => {
  try { return await fn(); } catch (err) { errors.push(`${name}: ${err.message}`); console.log(`ERROR ${name}: ${err.message}`); return null; }
};

const controlsSnap = await db.doc('controls/state').get();
const controls = controlsSnap.exists ? controlsSnap.data() : {};
const manual = { ...manualFile };
for (const [course, marks] of Object.entries(controls.manual || {})) manual[course] = { ...(manual[course] || {}), ...marks };
// Stemble (CHEM 103 online quizzes, 5%): the daily Stemble task writes "StudyHub Stemble (do not complete)" with lines
// "KIND | TITLE | DUE | STATUS | SCORE | MAX". The average of graded quizzes fills Quizzes unless he typed a mark himself.
await step('stemble', async () => {
  const hand = ((controls.manual || {})['CHEM 103'] || {}).Quizzes;
  if (typeof hand === 'number') return true;
  const { tasks: all } = await termTasks();
  const t = all.find((x) => x.content === 'StudyHub Stemble (do not complete)');
  if (!t) return true;
  let sc = 0, mx = 0, n = 0;
  for (const line of String(t.description || '').split('\n').slice(1)) {
    const f = line.split('|').map((x) => x.trim());
    const score = parseFloat(f[4]), max = parseFloat(f[5]);
    if (/^quiz$/i.test(f[0]) && max > 0 && Number.isFinite(score)) { sc += score; mx += max; n += 1; }
  }
  if (n) manual['CHEM 103'] = { ...(manual['CHEM 103'] || {}), Quizzes: Math.round((sc / mx) * 1000) / 10, _src: { Quizzes: `average of ${n} graded Stemble quiz${n === 1 ? '' : 'zes'}` } };
  return true;
});

// Marks typed into the app force a grade recalculation on the next run, whatever the mode.
const manualKey = JSON.stringify([controls.manual || {}, (manual['CHEM 103'] || {}).Quizzes]);
if (MODE === 'full' || manualKey !== (prev.manualSeen || '{}')) {
  const ok = await step('canvas', async () => { await syncCanvas(manual); return true; });
  if (ok) nextState.manualSeen = manualKey;
}
const tdResult = await step('todoist', () => syncTodoist(controls));
await step('agents', () => writeAgents(tdResult ? tdResult.runs : {}, tdResult ? tdResult.paused : []));
// Garmin (Personal API): at most once an hour. A failure never fails the sync; the last good pull is reused
// for up to a day, and an expired or revoked key raises one alert a day.
let health = prev.health && now.getTime() - (prev.health.at || 0) < 86400e3 ? prev.health : null, healthNote = '';
if (process.env.GARMIN_API_KEY && (!prev.health || now.getTime() - (prev.health.at || 0) >= 55 * 60e3)) {
  try {
    // The first pull backfills 4 weeks for the "your data" comparisons, and so does the first one that knows wake times;
    // later pulls read the last week.
    const backfill = !Object.values(prev.healthLog || {}).some((d) => d && d.wake != null);
    const g = await garminClient();
    let raw;
    try { raw = await pullHealth(g, dayKey(now), backfill ? 27 : 6); } catch (err) { if (!backfill) throw err; raw = await pullHealth(g, dayKey(now), 6); }
    health = { ...raw, at: now.getTime() };
    nextState.health = { ...health, nights: health.nights.slice(-10) };
    const hlog = { ...(prev.healthLog || {}) };
    for (const n of health.nights) { const { date, ...rest } = n; hlog[date] = { ...(hlog[date] || {}), ...rest }; }
    for (const [d, v] of Object.entries(health.bbPeak)) hlog[d] = { ...(hlog[d] || {}), bb: v };
    for (const [d, v] of Object.entries(health.hrv)) hlog[d] = { ...(hlog[d] || {}), hrv: v };
    for (const [d, v] of Object.entries(health.hrvMs)) hlog[d] = { ...(hlog[d] || {}), ms: v.ms };
    for (const k of Object.keys(hlog).sort().slice(0, -120)) delete hlog[k];
    nextState.healthLog = hlog;
    console.log(`garmin: ${health.nights.length} nights, ${Object.keys(health.bbPeak).length} days of Body Battery, ${health.activities.length} activities`);
  } catch (err) {
    healthNote = err.message; console.log(`garmin: ${err.message}`);
    if ((err.status === 401 || err.status === 403) && prev.garminAlertDay !== dayKey(now)) {
      alerts.push({ tag: 'garmin', title: 'Garmin key needs renewing', body: 'StudyHub could not sign in to Garmin, so sleep and workouts are not being used.', detail: `${err.message}\n\nThe Personal API key has probably expired or been deleted. Create a new one at connect.garmin.com/app/settings/personalApiToken and replace the GARMIN_API_KEY secret in the studyhub repo (Settings, Secrets and variables, Actions).` });
      nextState.garminAlertDay = dayKey(now);
    }
  }
}
await step('week', () => writeWeek(tdResult ? tdResult.tasks : [], tdResult ? tdResult.topics : [], tdResult ? tdResult.reviewed : null, tdResult ? tdResult.checks : [], tdResult ? tdResult.lectureMiss : {}, tdResult ? tdResult.practiced : {}, tdResult ? tdResult.review : {}));
// Aurora: NOAA's planetary Kp forecast for tonight's dark hours in Edmonton. Kp 5 or more is worth looking up for.
// Torque: read the finds and jokes his weekly writer left ("StudyHub Torque (do not complete)", format in public/voice.js),
// send his scheduled messages (`NOTIFY | YYYY-MM-DD HH:MM | TEXT`), and write the context note ("StudyHub Context (do not
// complete)") the writer reads: today, the comparisons that stand out (FACT) and every recent line with Vlad's verdict (SAID).
await step('torque', async () => {
  const { tasks: all, home } = await termTasks();
  if (!home) return true;
  const ed = (txt) => { const m = String(txt || '').trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/); return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:00-06:00`) : NaN; };
  const tq = all.find((x) => x.content === 'StudyHub Torque (do not complete)');
  const items = parseVoice(tq && tq.description), notes = [];
  for (const line of String((tq && tq.description) || '').split('\n').slice(1)) {
    const f = line.split('|').map((x) => x.trim());
    if (f[0] === 'NOTIFY' && f.length >= 3) { const at = ed(f[1]); if (at) notes.push({ at, text: f.slice(2).join(' | ') }); continue; }
  }
  await db.doc('hub/torque').set({ updatedAt: stamp, items: items.slice(0, 60) });
  nextState.voiceLog = voiceHistory(prev.voiceLog, items, now.getTime());
  const told = new Set(Array.isArray(prev.torqueTold) ? prev.torqueTold : []);
  for (const n of notes) {
    const id = `${n.at}:${n.text.slice(0, 24)}`;
    if (n.at <= now.getTime() && n.at > now.getTime() - 75 * 60e3 && !told.has(id)) { alerts.push({ tag: 'torque', title: 'Torque', body: n.text }); told.add(id); }
  }
  nextState.torqueTold = [...told].slice(-40);
  // the context note
  const tz = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const wk = (await db.doc('hub/week').get()).data() || {}, days = wk.days || [];
  const tqc = controls.tq || {};
  const loose = inOrder(controls);   // work has no set time: the notes must not name one
  const item = (i) => `${loose && (i.kind === 'block' || i.kind === 'review') ? 'any time' : i.time || ''} ${i.title}${i.course ? ` (${i.course})` : ''}${i.done ? ' [done]' : ''}`.trim();
  const out = [`CONTEXT v1 | written ${tz(now.getTime())} Edmonton`];
  out.push(`CHARGE | ${tqc.pct ?? '?'}% | ${tqc.mood || 'unknown'} (study over the last 3 days against the plan)`);
  if (tqc.total) out.push(`MONTH | ${tqc.done} of ${tqc.total} h | item: ${tqc.item || '-'} | ${tqc.unlocked ? 'earned' : 'not yet earned'}`);
  for (const [lab, d] of [['TODAY', days[0]], ['TOMORROW', days[1]]]) if (d) out.push(`${lab} | ${d.key} | ${(d.items || []).filter((i) => i.kind !== 'meal' && i.kind !== 'walk').map(item).join('; ').slice(0, 900) || 'nothing planned'}`);
  for (const f of exams) { const t = Date.parse(`${f.date}T${f.start}:00-06:00`), dd = Math.ceil((t - now.getTime()) / 86400e3); if (dd >= 0 && dd <= 35) out.push(`FINAL | ${f.code} | ${f.date} ${f.start} | in ${dd} days`); }
  if (health) {
    const last = (health.nights || []).slice(-1)[0], bb = Object.entries(health.bbPeak || {}).sort().slice(-1)[0];
    out.push(`BODY | last night ${last ? Math.round(last.min / 6) / 10 + ' h sleep' : 'no sleep data'} | Body Battery peak ${bb ? bb[1] : '?'} | recent activities: ${(health.activities || []).slice(-3).map((a) => `${a.date || ''} ${a.name || a.type || ''}`).join('; ') || 'none'}`);
  }
  const [grades, patterns, sess] = await Promise.all(['grades', 'patterns', 'sessions'].map(async (d) => (await db.doc(`hub/${d}`).get()).data() || {}));
  const facts = voiceFacts({ now: now.getTime(), sessions: sess.items, byCourse: patterns.byCourse, courses: grades.courses, calItems: calendar, focusLog: controls.focusLog, current: grades.winter, insight: insightNow });
  out.push(...factLines(facts), ...saidLines(nextState.voiceLog, controls.tqSaid));
  const ctx = all.find((x) => x.content === 'StudyHub Context (do not complete)'), description = out.join('\n').slice(0, 15000);
  if (!ctx) await td('/tasks', { method: 'POST', body: JSON.stringify({ content: 'StudyHub Context (do not complete)', description, project_id: home.id, priority: 1 }) });
  else if (ctx.description !== description) await td(`/tasks/${ctx.id}`, { method: 'POST', body: JSON.stringify({ description }) });
  console.log(`torque: ${items.length} finds and jokes, ${facts.length} facts, ${notes.length} scheduled messages`);
  return true;
});
await step('aurora', async () => {
  const r = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json');
  if (!r.ok) throw new Error(`SWPC HTTP ${r.status}`);
  const rows = (await r.json()).map((x) => (Array.isArray(x) ? { t: x[0], kp: x[1] } : { t: x.time_tag, kp: x.kp })).map((x) => ({ at: Date.parse(String(x.t).replace(' ', 'T') + (/Z$/.test(x.t) ? '' : 'Z')), kp: Number(x.kp) })).filter((x) => x.at && !isNaN(x.kp));
  const local = now.getTime() - 6 * 3600e3, hour = new Date(local).getUTCHours();
  const dayStart = Math.floor(local / 86400e3) * 86400e3 + 6 * 3600e3 - (hour < 6 ? 86400e3 : 0);
  const from = dayStart + 18 * 3600e3, to = dayStart + 30 * 3600e3;
  const tonight = rows.filter((x) => x.at + 3 * 3600e3 > Math.max(from, now.getTime() - 3 * 3600e3) && x.at < to).sort((x, y) => y.kp - x.kp)[0];
  const night = new Date(dayStart - 6 * 3600e3).toISOString().slice(0, 10);
  await db.doc('hub/aurora').set({ updatedAt: stamp, night, kp: tonight ? tonight.kp : 0, at: tonight ? tonight.at : 0, until: to });
  if (tonight && tonight.kp >= 5 && hour >= 16 && prev.auroraNight !== night) {
    const when = new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+6', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(tonight.at));
    alerts.push({ tag: 'aurora', title: 'Aurora likely tonight', body: `Kp ${tonight.kp.toFixed(1)} forecast around ${when}. Look north if the sky is clear.`, detail: `NOAA forecasts a planetary Kp index of ${tonight.kp.toFixed(1)} around ${when} tonight.\nIn Edmonton, Kp 5 usually means aurora visible to the north, and Kp 6 or more can put it overhead.\n\nIt needs a dark, clear sky away from street lights. This is a forecast, not a promise: it does not account for cloud.` });
    nextState.auroraNight = night;
  }
  console.log(`aurora: Kp ${tonight ? tonight.kp : 'n/a'} tonight`);
});

// A timer left running: one push when it is 30 minutes past its planned time, then one more every 2 hours.
{
  const f = controls.focusNow;
  if (f && f.start && !f.paused) {
    const ran = Math.round(elapsed(f, now.getTime()) / 60000), planned = f.planned || 90;   // open-ended study: first asked after 2 h
    const last = prev.timerNudge && prev.timerNudge.start === f.start ? prev.timerNudge.at : 0;
    if (!f.hid && ran >= planned + 30 && now.getTime() >= (f.check || 0) && now.getTime() - last >= 110 * 60e3) {
      alerts.push({ tag: 'timer', title: 'Still working on that task?', body: `${f.title} has been on the timer for ${Math.floor(ran / 60)} h ${ran % 60} min.`, detail: `Timer started for: ${f.title}\n${f.planned ? `Planned: ${f.planned} min. ` : ''}Running: ${ran} min.\n\nOpen the app to keep it running or stop it, so forgotten minutes do not distort your stats or the planner.` });
      nextState.timerNudge = { start: f.start, at: now.getTime() };
    }
  }
}
await step('alerts', () => sendAlerts(tdResult ? tdResult.runs : {}));
await internal.set(nextState);
await db.doc('hub/status').set({ updatedAt: stamp, mode: MODE, errors, planCalendarId: nextState.planCalendarId || '', planNote, garmin: health ? { at: health.at, note: healthNote } : { at: 0, note: healthNote || (process.env.GARMIN_API_KEY ? '' : 'no key') } });
console.log(`done: mode=${MODE}, errors=${errors.length}`);
if (errors.length) process.exit(1);
