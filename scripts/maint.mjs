// One-off maintenance on controls/state. ACTION=inspect prints the timer log; ACTION=fix trims forgotten runs and resets the build.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
const ref = db.doc('controls/state');
const c = (await ref.get()).data() || {};
const log = Array.isArray(c.focusLog) ? c.focusLog : [];
const day = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const bad = (e) => e && e.m > Math.max((e.p || 25) * 2, (e.p || 25) + 60);
for (const e of log) console.log(`${day(e.s)}  ${String(e.m).padStart(4)} min  planned ${String(e.p).padStart(3)}  ${e.f ? 'finished' : 'stopped '}  ${bad(e) ? 'FORGOTTEN?' : ''}  ${e.c || ''}`);
console.log(`doneAt this month: ${Object.values(c.doneAt || {}).filter((ms) => ms > Date.UTC(2026, 10, 1)).length}, reviewed: ${Object.values(c.reviewed || {}).filter((ms) => ms > Date.UTC(2026, 10, 1)).length}, buildReset: ${c.buildReset || 'none'}`);
if (process.env.ACTION === 'inspect') {
  const w = (await db.doc('hub/week').get()).data() || {};
  for (const d of (w.days || []).slice(0, 11)) for (const i of d.items) if (/Contest|Check:/i.test(i.title)) console.log(`plan ${d.key} ${i.time} ${i.kind} ${i.id} | ${i.title} | ${i.sub}`);
  for (const d of (w.days || []).slice(1, 2)) console.log('day1', d.key, (d.items || []).map((i) => `${i.time} ${i.title}`).join(' ; '), 'planned', d.plannedMin);
  console.log('unplaced', JSON.stringify((w.unplaced || []).map((u) => u.title || u)));
  console.log('day0', w.days && w.days[0] && w.days[0].key, (w.days[0].items || []).map((i) => `${i.time} ${i.title}`).join(' ; '));
  const qz = (await db.doc('hub/quiz').get()).data() || {};
  console.log('quiz lc', (qz.items || []).filter((q) => q.lc).map((q) => `${q.lc} rv=${!!q.rv}`).join(', '));
  for (const t of (w.todos || [])) if (/ENCMP/i.test(t.title)) console.log(`todo ${t.id} ${t.due} est ${t.est} logged ${t.logged} | ${t.title}`);
  for (const o of (w.overdue || [])) console.log('overdue', JSON.stringify(o));
  console.log('focusNow', JSON.stringify(c.focusNow || null));
  console.log('doneAt', JSON.stringify(Object.entries(c.doneAt || {}).slice(-6)));
  const dl = Array.isArray(c.dropLog) ? c.dropLog : [];
  console.log('dropLog', dl.length, JSON.stringify(dl.slice(-8).map((d) => ({ k: d.k, id: d.id, crafted: d.crafted, at: day(d.at || 0) }))));
  for (const d of (w.days || []).slice(0, 2)) for (const i of d.items) if (/quiz|Quiz/.test(i.title) || i.kind === 'block' || i.kind === 'review') console.log(`item ${d.key} ${i.time} ${i.kind} ${i.id} todo=${i.todo || ''} part=${i.part || ''} | ${i.title} | ${i.sub || ''} | done=${!!(c.doneAt || {})[i.id]}`);
  for (const t of (w.todos || [])) if (/quiz 10|Quiz 10/i.test(t.title)) console.log('todo', JSON.stringify(t));
  console.log('doneToday', JSON.stringify(Object.entries(c.doneAt || {}).filter(([, ms]) => ms > Date.now() - 20 * 3600e3)));
}
if (process.env.ACTION === 'fix') {
  const fixed = log.map((e) => (bad(e) ? { ...e, m: e.p || 25, x: e.m } : e));
  await ref.set({ focusLog: fixed, buildReset: Date.now() }, { merge: true });
  console.log(`fixed ${log.filter(bad).length} forgotten run(s); build reset at ${day(Date.now())}`);
}
// ACTION=redo-check: forget answers to one lecture check so it can be taken again (CHECK=lc-<course>-<date>).
if (process.env.ACTION === 'redo-check' && /^lc-[a-z]+\d+-\d{4}-\d\d-\d\d$/.test(process.env.CHECK || '')) {
  const id = process.env.CHECK, { FieldValue } = await import('firebase-admin/firestore');
  const quiz = Object.keys(c.quiz || {}).filter((k) => k.startsWith(id));
  const upd = { [`doneAt.${id}`]: FieldValue.delete() };
  for (const k of quiz) upd[`quiz.${k}`] = FieldValue.delete();
  await ref.update(upd);
  console.log(`redo-check ${id}: cleared ${quiz.length} answers and the done mark`);
}
// ACTION=undone: take back a done mark (CHECK=<task id>) before the sync closes the Todoist task.
if (process.env.ACTION === 'undone' && /^[A-Za-z0-9_-]{6,80}$/.test(process.env.CHECK || '')) {
  const id = process.env.CHECK, { FieldValue } = await import('firebase-admin/firestore');
  await ref.update({ doneTasks: FieldValue.arrayRemove(id), [`doneAt.${id}`]: FieldValue.delete() });
  console.log(`undone ${id}`);
}
