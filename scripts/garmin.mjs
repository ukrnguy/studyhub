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
