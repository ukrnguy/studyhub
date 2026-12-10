// Publishes the checked practice exams in content/finals/ to hub/finals, which only the owner can read.
// The exam text stays out of public/, because hosted files are readable by anyone with the address.
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function loadPacks(dir = new URL('../content/finals/', import.meta.url)) {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const p = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    for (const q of p.questions) if (q.scheme.reduce((n, l) => n + l.m, 0) !== q.marks) throw new Error(`${f} ${q.id}: scheme does not add up`);
    if (p.questions.reduce((n, q) => n + q.marks, 0) !== p.total) throw new Error(`${f}: questions do not add up to ${p.total}`);
    return p;
  }).sort((a, b) => a.course.localeCompare(b.course) || a.n - b.n);
}

// Per-course intel (marks against the class, review order, mistake types), one file per course in content/finals/intel/.
export function loadIntel(dir = new URL('../content/finals/intel/', import.meta.url)) {
  const out = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) { const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8')); out[d.course] = d; }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const packs = loadPacks();
  const exams = JSON.parse(readFileSync(new URL('../config/exams.json', import.meta.url), 'utf8')).finals;   // so the app can still show a course after its exam day
  await getFirestore().doc('hub/finals').set({ updatedAt: new Date().toISOString(), packs, exams, intel: loadIntel() });
  console.log(`hub/finals: ${packs.length} pack(s)`);
}
