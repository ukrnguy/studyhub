// Photo marking through Firebase AI Logic (Gemini Developer API, no-cost tier). No key of ours is involved:
// it uses the app's public Firebase config. Only the question, the scheme and the chosen photos are sent.
import { markPrompt, parseScan, tryNextModel } from './core.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0';
// Fastest good marker first: on 2026-12-05 the same photo took 3 s on 3.5-flash (low thinking) and over 60 s on 3.8-flash.
const MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
const WAIT_MS = 45000;
// Public reCAPTCHA Enterprise site key for App Check (not a secret; it only works on this app's addresses).
const APP_CHECK_SITE_KEY = '6LdJW0AuAAAAAAUNv0mHKCX1d_1hwqxxRV_3Y2-h';
let sdk = null;
async function load(config) {
  if (!sdk) {
    sdk = Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-ai.js`), APP_CHECK_SITE_KEY ? import(`${SDK}/firebase-app-check.js`) : null]).then(([a, ai, check]) => {
      const app = a.getApps().find((x) => x.name === 'finals-ai') || a.initializeApp(config, 'finals-ai');
      if (check) check.initializeAppCheck(app, { provider: new check.ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
      return { ai, handle: ai.getAI(app, { backend: new ai.GoogleAIBackend() }) };
    }).catch((e) => { sdk = null; throw e; });
  }
  return sdk;
}
// Phone photos are large: shrink to 1600 px before sending.
export async function shrink(file) {
  let img;
  try { img = await createImageBitmap(file); } catch {
    const url = URL.createObjectURL(file);
    try { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image')); i.src = url; }); }
    finally { URL.revokeObjectURL(url); }
  }
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
export function friendly(err) {
  const m = String((err && (err.message || err.code)) || err);
  if (/app.?check|401|unauthenticated/i.test(m)) return 'In-app scanning needs one more setup step (App Check). Use school Gemini or tick the lines yourself.';
  if (/429|quota|exhausted/i.test(m)) return 'Today\'s free Gemini quota is used up. Mark it yourself or use school Gemini.';
  if (/abort|time(d )?.?out/i.test(m)) return 'Gemini took too long. Try again, or mark it yourself.';
  if (/fetch|network|offline/i.test(m)) return 'No connection to Gemini. Check the internet and try again.';
  if (/unreadable|JSON/i.test(m)) return 'Gemini sent a reply I could not read. Try again.';
  return 'Scan failed: ' + m.slice(0, 160);
}
export async function scan(config, photos, q) {
  const { ai, handle } = await load(config);
  const ask = markPrompt(q) + '\nReply as JSON only: {"lines":[{"line":1,"awarded":true,"why":"short reason"}],"advice":"one habit","unreadable":""}';
  const parts = [{ text: ask }, ...photos.map((url) => ({ inlineData: { mimeType: 'image/jpeg', data: url.split(',')[1] } }))];
  let last;
  for (const name of MODELS) {
    try {
      const generationConfig = { responseMimeType: 'application/json', temperature: 0 };
      if (!name.endsWith('lite')) generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
      const model = ai.getGenerativeModel(handle, { model: name, generationConfig }, { timeout: WAIT_MS });
      const res = await model.generateContent(parts);
      return { ...parseScan(res.response.text(), q), model: name };
    } catch (e) {
      last = e;
      if (!tryNextModel(e.message)) break;
    }
  }
  throw last;
}
