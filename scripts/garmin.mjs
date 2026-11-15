// Garmin Connect Personal API (official, pull-only). The key lives only in the GARMIN_API_KEY secret.
// The key is exchanged for a 24-hour bearer token on every run; nothing is cached or logged.
const BASE = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';

export class GarminError extends Error {
  constructor(status, path) { super(`Garmin HTTP ${status} on ${path.split('?')[0]}`); this.status = status; this.path = path; }
}

export async function garminClient(key = process.env.GARMIN_API_KEY) {
  if (!key || !key.trim()) throw new GarminError(0, 'no GARMIN_API_KEY');
  const r = await fetch(BASE + TOKEN_PATH, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${key.trim()}` } });
  if (!r.ok) throw new GarminError(r.status, TOKEN_PATH);
  const token = (await r.text()).trim();
  const get = async (path, query = {}) => {
    const u = new URL(BASE + path);
    for (const [k, v] of Object.entries(query)) if (v !== undefined) u.searchParams.set(k, String(v));
    const res = await fetch(u, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new GarminError(res.status, path);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  return { get, raw: async (path) => fetch(BASE + path, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } }) };
}

// What the planner needs, nothing more: minutes slept per night, the day's Body Battery peak,
// HRV status, and workout start/end times with their type. Raw answers are not stored.
export async function pullHealth(g, todayKey, days = 6) {
  const back = (n) => new Date(Date.parse(todayKey + 'T12:00:00Z') - n * 86400e3).toISOString().slice(0, 10);
  const s = back(days), e = todayKey;
  const [sleep, daily, hrv, acts] = await Promise.all([
    g.get('/sleep-service/sleep/dailySleepSummariesByDate', { startDate: s, endDate: e }),
    g.get('/usersummary-service/v2/dailysummaries', { startDate: s, endDate: e }),
    g.get(`/hrv-service/hrv/daily/${s}/${e}`).catch(() => null),
    g.get('/activitylist-service/activities/search/activities', { start: 0, limit: 40, startDate: back(13), endDate: e }),
  ]);
  // Local timestamps come as local wall time in ms: minutes past midnight.
  const clock = (ms) => (typeof ms === 'number' && ms > 0 ? Math.round((ms % 86400000) / 60000) : null);
  const nights = (Array.isArray(sleep) ? sleep : [])
    .filter((n) => n && n.calendarDate && n.sleepTimeSeconds > 0)
    .map((n) => ({ date: n.calendarDate, min: Math.round(n.sleepTimeSeconds / 60), bed: clock(n.sleepStartTimestampLocal), wake: clock(n.sleepEndTimestampLocal) }));
  const bbPeak = {};
  for (const d of ((daily && daily.data) || [])) if (d && d.calendarDate && d.bodyBattery && d.bodyBattery.maxValue > 0) bbPeak[d.calendarDate] = d.bodyBattery.maxValue;
  const hrvStatus = {};
  for (const h of ((hrv && hrv.hrvSummaries) || [])) if (h && h.calendarDate && h.status) hrvStatus[h.calendarDate] = h.status;
  const gmt = (x) => Date.parse(String(x).replace(' ', 'T') + 'Z');
  const activities = (Array.isArray(acts) ? acts : [])
    .filter((a) => a && a.startTimeGMT && a.duration > 0)
    .map((a) => { const start = gmt(a.startTimeGMT); return { start, end: start + Math.round((a.elapsedDuration || a.duration) * 1000), type: (a.activityType && a.activityType.typeKey) || '', km: a.distance > 0 ? Math.round(a.distance / 100) / 10 : 0 }; })
    .filter((a) => a.start > 0);
  return { nights, bbPeak, hrv: hrvStatus, activities };
}
