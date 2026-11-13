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
if (process.env.ACTION === 'fix') {
  const fixed = log.map((e) => (bad(e) ? { ...e, m: e.p || 25, x: e.m } : e));
  await ref.set({ focusLog: fixed, buildReset: Date.now() }, { merge: true });
  console.log(`fixed ${log.filter(bad).length} forgotten run(s); build reset at ${day(Date.now())}`);
}
