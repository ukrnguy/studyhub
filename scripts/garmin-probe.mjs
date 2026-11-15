// One-off probe: records the SHAPE of each Personal API answer (keys and types, no values),
// so the sync can be built against real responses. Output: probe.json on branch garmin-probe-out.
import fs from 'node:fs';
import { garminClient } from './garmin.mjs';

const shape = (v, depth = 0) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return v.length ? [`len ${v.length}`, shape(v[0], depth + 1)] : ['len 0'];
  if (typeof v === 'object') return depth > 5 ? 'object' : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x, depth + 1)]));
  return typeof v;
};
const day = (o) => new Date(Date.now() - 6 * 3600e3 - o * 86400e3).toISOString().slice(0, 10);
const s = day(6), e = day(0), out = { ranAt: new Date().toISOString(), range: [s, e] };
const g = await garminClient().catch((err) => { out.token = err.message; return null; });
if (g) {
  out.token = 'ok';
  const paths = {
    sleep: [`/sleep-service/sleep/dailySleepSummariesByDate`, { startDate: s, endDate: e }],
    sleepDay: [`/sleep-service/sleep/dailySleep`, { date: e }],
    bodyBattery: [`/wellness-service/wellness/bodyBattery/reports/daily`, { startDate: s, endDate: e }],
    hrv: [`/hrv-service/hrv/daily/${s}/${e}`, {}],
    daily: [`/usersummary-service/v2/dailysummaries`, { startDate: s, endDate: e }],
    activities: [`/activitylist-service/activities/search/activities`, { start: 0, limit: 5, startDate: day(13), endDate: e }],
  };
  for (const [name, [p, q]] of Object.entries(paths)) {
    try { const v = await g.get(p, q); out[name] = shape(v); if (name === 'activities' && Array.isArray(v)) out.activityTypes = [...new Set(v.map((a) => a && a.activityType && a.activityType.typeKey))]; }
    catch (err) { out[name] = err.message; }
  }
  // Endpoints that may not be in the personal tier: status codes only.
  for (const [name, p] of Object.entries({ readiness: `/metrics-service/metrics/trainingreadiness/${e}`, calendar: `/calendar-service/year/2026/month/10`, schedule: `/workout-service/schedule/${e}`, workouts: `/workout-service/workouts` })) {
    try { const r = await g.raw(p); out[name] = r.status; } catch (err) { out[name] = err.message; }
  }
}
fs.writeFileSync('probe.json', JSON.stringify(out, null, 1));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, typeof v === 'object' ? 'shape' : v])));
