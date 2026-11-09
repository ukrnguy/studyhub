// StudyHub sync job. Reads Canvas, Todoist and the calendar feed, computes grades and
// patterns, and writes hub/* documents to Firestore. Runs on GitHub Actions.
// Logs print counts only, never marks.
import fs from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import IcalExpander from 'ical-expander';
import cronParser from 'cron-parser';
import { computeCourse, termGpa, submissionPatterns } from './grades.mjs';

const TZ = 'America/Edmonton';
const MODE = process.env.SYNC_MODE || 'full';           // 'full' includes Canvas, 'light' skips it
const cfg = JSON.parse(fs.readFileSync('config/courses.json', 'utf8'));
const manualFile = JSON.parse(fs.readFileSync('config/manual.json', 'utf8'));
const agentSeed = JSON.parse(fs.readFileSync('data/agents.json', 'utf8'));

initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
const now = new Date();
const stamp = now.toISOString();
const errors = [];

const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const dayLabel = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' }).format(d);
const timeLabel = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: false }).format(d);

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
    const groups = await canvasAll(`${CANVAS}/courses/${id}/assignment_groups?include[]=assignments&include[]=submission&per_page=50`);
    shells[id] = { current: ((c.enrollments || [])[0] || {}).computed_current_score ?? null, groups };
  }
  const courses = cfg.courses.map((c) => computeCourse(c, shells, manual, cfg));
  const gpa = termGpa(courses, cfg);
  await db.doc('hub/grades').set({
    updatedAt: stamp, target: cfg.target, termGpa: gpa.gpa, gpaNote: gpa.note, scaleNote: cfg.scaleNote, courses,
  });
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

const FEED_TITLE = 'StudyHub Feed (do not complete)';
async function syncTodoist(controls) {
  const projects = await tdAll('/projects');
  const term = projects.filter((p) => /^(Fall 2026|Winter 2027)$/.test(p.name));
  const fall = term.find((p) => p.name === 'Fall 2026');
  let tasks = [];
  for (const p of term) tasks.push(...await tdAll(`/tasks?project_id=${p.id}`));

  // Feed task: agents add one comment per run, first line "STUDYHUB|<agent-id>|<ISO time>|<status>".
  let feed = tasks.find((t) => t.content === FEED_TITLE);
  const paused = Object.entries(controls.agents || {}).filter(([, v]) => v && v.paused).map(([k]) => k);
  const description = [
    'Written by the StudyHub sync job. Agents: read the PAUSED line before doing any work.',
    `PAUSED: ${paused.length ? paused.join(', ') : 'none'}`,
    `Updated: ${stamp}`,
  ].join('\n');
  if (!feed && fall) {
    feed = await td('/tasks', { method: 'POST', body: JSON.stringify({ content: FEED_TITLE, description, project_id: fall.id, priority: 1 }) });
  } else if (feed && !String(feed.description || '').includes(`PAUSED: ${paused.length ? paused.join(', ') : 'none'}`)) {
    await td(`/tasks/${feed.id}`, { method: 'POST', body: JSON.stringify({ description }) });
  }
  const runs = {};
  if (feed) {
    for (const c of await tdAll(`/comments?task_id=${feed.id}`)) {
      const [head, ...rest] = String(c.content || '').split('\n');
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
    await db.doc('controls/state').set({ doneTasks: [] }, { merge: true });
    tasks = tasks.filter((t) => !done.includes(t.id));
  }
  tasks = tasks.filter((t) => !/\(do not complete\)/i.test(t.content));
  console.log(`todoist: ${tasks.length} open tasks, ${Object.keys(runs).length} agents with feed entries`);
  return { tasks, runs, paused };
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

// ---------- Calendar + week ----------
async function writeWeek(tasks) {
  const r = await fetch(process.env.CALENDAR_ICS_URL);
  if (!r.ok) throw new Error(`Calendar HTTP ${r.status}`);
  const expander = new IcalExpander({ ics: await r.text(), maxIterations: 5000 });
  const start = new Date(now.getTime() - 12 * 3600e3);
  const end = new Date(now.getTime() + 8 * 86400e3);
  const { events, occurrences } = expander.between(start, end);
  const items = [
    ...events.map((e) => ({ start: e.startDate.toJSDate(), end: e.endDate.toJSDate(), title: e.summary, allDay: e.startDate.isDate, where: e.location || '' })),
    ...occurrences.map((o) => ({ start: o.startDate.toJSDate(), end: o.endDate.toJSDate(), title: o.item.summary, allDay: o.startDate.isDate, where: o.item.location || '' })),
  ];
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() + i * 86400e3);
    const key = dayKey(d);
    const cal = items
      .filter((it) => (it.allDay ? it.start.toISOString().slice(0, 10) === key : dayKey(it.start) === key))
      .sort((a, b) => a.start - b.start)
      .map((it) => ({ kind: 'event', time: it.allDay ? 'all day' : `${timeLabel(it.start)}–${timeLabel(it.end)}`, title: it.title, where: it.where }));
    const due = tasks
      .filter((t) => t.due && String(t.due.date).slice(0, 10) === key)
      .map((t) => ({ kind: 'task', id: t.id, time: String(t.due.date).length > 10 ? 'due ' + timeLabel(new Date(t.due.datetime || t.due.date)) : 'due', title: t.content, priority: 5 - (t.priority || 1) }));
    days.push({ key, label: dayLabel(d), items: [...cal, ...due] });
  }
  const today = dayKey(now);
  const overdue = tasks
    .filter((t) => t.due && String(t.due.date).slice(0, 10) < today)
    .map((t) => ({ id: t.id, title: t.content, due: String(t.due.date).slice(0, 10) }))
    .sort((a, b) => a.due.localeCompare(b.due));
  await db.doc('hub/week').set({ updatedAt: stamp, days, overdue });
  console.log(`week: ${items.length} calendar items, ${overdue.length} overdue tasks`);
}

// ---------- run ----------
const step = async (name, fn) => {
  try { return await fn(); } catch (err) { errors.push(`${name}: ${err.message}`); console.log(`ERROR ${name}: ${err.message}`); return null; }
};

const controlsSnap = await db.doc('controls/state').get();
const controls = controlsSnap.exists ? controlsSnap.data() : {};
const manual = { ...manualFile };
for (const [course, marks] of Object.entries(controls.manual || {})) manual[course] = { ...(manual[course] || {}), ...marks };

if (MODE === 'full') await step('canvas', () => syncCanvas(manual));
const tdResult = await step('todoist', () => syncTodoist(controls));
await step('agents', () => writeAgents(tdResult ? tdResult.runs : {}, tdResult ? tdResult.paused : []));
await step('week', () => writeWeek(tdResult ? tdResult.tasks : []));
await db.doc('hub/status').set({ updatedAt: stamp, mode: MODE, errors });
console.log(`done: mode=${MODE}, errors=${errors.length}`);
if (errors.length) process.exit(1);
