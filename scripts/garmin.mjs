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

const num = (x, any) => (typeof x === 'number' && Number.isFinite(x) && (any || x > 0) ? Math.round(x) : null);
const mins = (s) => (typeof s === 'number' && s >= 0 ? Math.round(s / 60) : null);
// Firestore refuses undefined, and empty fields only take room.
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v != null || k === 'bed' || k === 'wake'));

// What the planner and the Body card need, nothing more: each night (length, bed and wake times, stages, score, heart
// rate), Garmin's sleep need and sleep window, the day's Body Battery peak, HRV, and workout start/end times with their
// type. Raw answers are not stored, and nothing here is ever logged: this repository's run logs are public.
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
    .map((n) => clean({
      date: n.calendarDate, min: Math.round(n.sleepTimeSeconds / 60), bed: clock(n.sleepStartTimestampLocal), wake: clock(n.sleepEndTimestampLocal),
      deep: mins(n.deepSleepSeconds), rem: mins(n.remSleepSeconds), awake: mins(n.awakeSleepSeconds), nap: mins(n.napTimeSeconds) || null,
      hr: num(n.avgHeartRate), score: num(((n.sleepScores || {}).overall || {}).value),
      // Garmin's estimates: how much sleep the coming night needs, and when the body clock is ready for it.
      need: num((n.nextSleepNeed || {}).actual), needNow: num((n.sleepNeed || {}).actual),
      winFrom: num((n.sleepAlignment || {}).optimalSleepWindowStartMins, true), winTo: num((n.sleepAlignment || {}).optimalSleepWindowEndMins, true),
    }));
  const bbPeak = {};
  for (const d of ((daily && daily.data) || [])) if (d && d.calendarDate && d.bodyBattery && d.bodyBattery.maxValue > 0) bbPeak[d.calendarDate] = d.bodyBattery.maxValue;
  const hrvStatus = {};
  for (const h of ((hrv && hrv.hrvSummaries) || [])) if (h && h.calendarDate && h.status) hrvStatus[h.calendarDate] = h.status;
  // Last night's HRV in milliseconds against Garmin's own balanced range for him.
  const hrvMs = {};
  for (const h of ((hrv && hrv.hrvSummaries) || [])) if (h && h.calendarDate && h.lastNightAvg > 0) hrvMs[h.calendarDate] = clean({ ms: h.lastNightAvg, lo: num((h.baseline || {}).balancedLow), hi: num((h.baseline || {}).balancedUpper) });
  const gmt = (x) => Date.parse(String(x).replace(' ', 'T') + 'Z');
  const activities = (Array.isArray(acts) ? acts : [])
    .filter((a) => a && a.startTimeGMT && a.duration > 0)
    .map((a) => { const start = gmt(a.startTimeGMT); return { start, end: start + Math.round((a.elapsedDuration || a.duration) * 1000), type: (a.activityType && a.activityType.typeKey) || '', km: a.distance > 0 ? Math.round(a.distance / 100) / 10 : 0 }; })
    .filter((a) => a.start > 0);
  return { nights, bbPeak, hrv: hrvStatus, hrvMs, activities };
}
