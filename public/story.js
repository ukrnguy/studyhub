// The semester story: when the next scene is due, and the player that shows it.
// The scenes are sealed on purpose, so nobody reading the code spoils them. tools/story-seal.mjs makes the sealed files.
// Pictures inside them: Milky Way panorama by Axel Mellinger; Moon, Earth and cloud maps from NASA imagery; fonts under the SIL Open Font License.
import { TERM } from './courses.js';
import { FILES } from './story/files.js';

export const COUNT = 12;            // scenes that exist so far
const LONG = [0, 5, 11];            // the longer ones keep at least four days between them
const SECOND = 6;                   // from here on it waits for the second week, so syllabus week stays the introduction
const DAY = 86400e3, dayNo = (ms) => Math.floor((ms - 6 * 3600e3) / DAY); // Edmonton days
const OPEN = Date.parse(TERM.start + 'T00:00:00-06:00');

// Pure. The scene a finished session earns right now, or null. rec is controls.story: { at: { 0: ms, 1: ms }, ready: ms }.
export function nextScene(rec, now, open = OPEN) {
  if (now < open) return null;
  const at = (rec && rec.at) || {};
  let i = 0; while (at[i]) i += 1;
  if (i >= COUNT) return null;
  if (i && dayNo(at[i - 1]) >= dayNo(now)) return null;           // one a day at most
  if (i >= SECOND && now < open + 7 * DAY) return null;
  const k = LONG.indexOf(i);
  if (k > 0 && dayNo(now) - dayNo(at[LONG[k - 1]]) < 4) return null;
  return i;
}
// Pure. A scene that was earned and not watched yet. It waits as long as it has to.
export function waiting(rec, now, open = OPEN) {
  const i = nextScene(rec, now, open);
  if (i === null || !rec || !rec.ready) return null;
  return i && rec.ready <= rec.at[i - 1] ? null : i;
}

// How many scenes were watched. The build notes open with the first part.
export const watched = (rec) => Object.keys((rec && rec.at) || {}).length;

// ---------- the sealed files ----------
const BOX = 'studyhub-story', SEED = 0x5d1e7a93;
export function unseal(buf) {
  const head = new Uint8Array(buf, 0, 4), body = buf.slice(4), n = body.byteLength >> 2, w = new Uint32Array(body, 0, n), tail = new Uint8Array(body, n * 4);
  let s = (SEED ^ body.byteLength) >>> 0 || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; };
  for (let i = 0; i < n; i += 1) w[i] ^= next();
  for (let i = 0; i < tail.length; i += 1) tail[i] ^= next() & 255;
  return { zip: head[0] === 1, body };
}
const shelf = async () => { try { return await caches.open(BOX); } catch { return null; } }; // null in a private window
async function sealed(name, tick = () => {}) {
  const url = `/story/${name}.bin?v=${FILES[name]}`, box = await shelf();
  let res = box && await box.match(url).catch(() => null), fresh = false;
  if (!res) { res = await fetch(url); fresh = true; if (!res.ok) throw new Error('story ' + res.status); }
  const total = Number(res.headers.get('content-length')) || 7e6, rd = res.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tick(Math.min(0.99, n / total)); }
  const raw = new Uint8Array(n); let o = 0; for (const p of parts) { raw.set(p, o); o += p.length; }
  if (fresh && box) box.put(url, new Response(raw.slice().buffer)).catch(() => {});
  const { zip, body } = unseal(raw.buffer);
  tick(1);
  return zip ? new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : body;
}
let lib = null;
const player = () => (lib ||= sealed('m').then((b) => {
  const url = URL.createObjectURL(new Blob([b], { type: 'text/javascript' }));
  return import(url).finally(() => URL.revokeObjectURL(url));
}).catch((err) => { lib = null; throw err; }));

// Fetches what the next scene needs ahead of time, so it opens at once. Old versions are cleared out.
export async function preload(i) {
  const box = await shelf(); if (!box) return;
  try {
    const keep = Object.keys(FILES).map((n) => `/story/${n}.bin?v=${FILES[n]}`);
    for (const r of await box.keys()) { const u = new URL(r.url); if (!keep.includes(u.pathname + u.search)) await box.delete(r); }
    const m = await player();
    for (const n of m.needs(i)) if (!(await box.match(`/story/${n}.bin?v=${FILES[n]}`))) await sealed(n);
  } catch { /* it loads when opened instead */ }
}
// Plays scene i. save(patch) is called for anything worth remembering; the promise resolves to true if it was watched to the end.
export async function playScene(i, rec, save, calm) {
  const m = await player();
  return new Promise((done) => { m.play({ id: i, rec: rec || {}, get: sealed, save, calm, close: (finished) => done(!!finished) }); });
}
