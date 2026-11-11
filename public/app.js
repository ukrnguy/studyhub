// StudyHub app: sign-in, live data from Firestore, light controls, push alerts.
// Data is written by the sync job under hub/*. This page writes only controls/state and devices/*.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, doc, onSnapshot, setDoc, arrayUnion }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { TABS, renderTab, lastSync, phaseOf } from './render.js';

// Public project identifiers (not secrets). Access is enforced by sign-in + database rules.
const firebaseConfig = {
  apiKey: 'AIzaSyAqut4YaN9tIhoX0WqOqmx_BODGpR7XGa0',
  authDomain: 'studyhub-edae9.firebaseapp.com',
  projectId: 'studyhub-edae9',
  storageBucket: 'studyhub-edae9.firebasestorage.app',
  messagingSenderId: '212876516987',
  appId: '1:212876516987:web:53fbce36687df384900cde',
};
const VAPID_KEY = 'BJGHAUYzR-W_vD_fPqM9oa7itH7GCM3glT_KmMMMF48xdh6y9sluY-gN4hyo5XJ-Y7s2w2TqUB8Yqrk0buoofEg';

// Sign-in must run on the same domain as the app, or the phone drops the result.
if (location.hostname === 'studyhub-edae9.web.app') {
  location.replace('https://studyhub-edae9.firebaseapp.com' + location.pathname + location.hash);
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const $ = (id) => document.getElementById(id);
const state = { tab: 'home', data: {}, controls: {}, denied: false, canAlert: false };
let unsubs = [];

const swReady = 'serviceWorker' in navigator ? navigator.serviceWorker.register('/sw.js').catch(() => null) : Promise.resolve(null);
const alertsPossible = () => 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
state.canAlert = alertsPossible() && Notification.permission === 'default';

// ---------- sign-in ----------
const standalone = window.matchMedia('(display-mode: standalone)').matches;
const showAuthError = (err) => {
  if (!err || err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
  $('gate-msg').textContent = 'Sign-in failed: ' + (err.code || err.message || 'unknown error');
};
$('signin').addEventListener('click', async () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  $('gate-msg').textContent = 'Signing in…';
  try {
    if (standalone) await signInWithRedirect(auth, provider);
    else await signInWithPopup(auth, provider);
  } catch (err) {
    if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
      await signInWithRedirect(auth, provider).catch(showAuthError);
    } else showAuthError(err);
  }
});
getRedirectResult(auth).catch(showAuthError);
$('signout').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, (user) => {
  unsubs.forEach((u) => u());
  unsubs = [];
  state.data = {};
  state.denied = false;
  $('gate').hidden = !!user;
  $('app').hidden = !user;
  if (!user) return;
  unsubs.push(onSnapshot(doc(db, 'controls', 'state'), (snap) => { state.controls = snap.exists() ? snap.data() : {}; render(); }, () => {}));
  for (const key of ['grades', 'agents', 'week', 'suggestions', 'patterns', 'status']) {
    unsubs.push(onSnapshot(doc(db, 'hub', key), (snap) => { state.data[key] = snap.exists() ? snap.data() : null; render(); },
      (err) => { if (err.code === 'permission-denied') state.denied = true; render(); }));
  }
  if (alertsPossible() && Notification.permission === 'granted') registerDevice().catch(() => {});
  render();
});

// ---------- push alerts ----------
async function registerDevice() {
  const { getMessaging, getToken } = await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js');
  const reg = (await swReady) || (await navigator.serviceWorker.ready);
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
  if (token) await setDoc(doc(db, 'devices', token), { updatedAt: new Date().toISOString(), agent: navigator.userAgent.slice(0, 120) });
  return token;
}
async function enableAlerts(button) {
  button.disabled = true;
  button.textContent = 'Turning on…';
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Permission was not granted');
    await registerDevice();
    state.canAlert = false;
    banner('Alerts are on for this device.');
  } catch (err) {
    banner('Alerts not enabled: ' + (err.code || err.message));
    button.disabled = false;
    button.textContent = 'Turn on alerts';
    return;
  }
  render();
}

// ---------- navigation + light controls ----------
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => { state.tab = b.dataset.tab; render(); window.scrollTo(0, 0); }));
document.querySelector('main').addEventListener('click', async (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { state.tab = go.dataset.go; render(); window.scrollTo(0, 0); return; }
  if (e.target.id === 'alerts') { enableAlerts(e.target); return; }
  const b = e.target.closest('button.act');
  if (!b) return;
  const ref = doc(db, 'controls', 'state');
  const id = b.dataset.id;
  b.disabled = true;
  try {
    if (b.dataset.act === 'mark') {
      const raw = b.parentElement.querySelector('input').value.trim();
      const v = raw === '' ? null : Number(raw);
      if (v !== null && !(v >= 0 && v <= 100)) throw { code: 'enter a percent from 0 to 100' };
      await setDoc(ref, { manual: { [b.dataset.course]: { [b.dataset.name]: v } } }, { merge: true });
      banner(v === null ? 'Mark cleared.' : 'Mark saved. Grades update at the next sync.');
    }
    if (b.dataset.act === 'pause') await setDoc(ref, { agents: { [id]: { paused: !b.dataset.paused } } }, { merge: true });
    if (b.dataset.act === 'done' && id.startsWith('rv-')) await setDoc(ref, { reviewed: { [id]: Date.now() } }, { merge: true });
    else if (b.dataset.act === 'done') await setDoc(ref, { doneTasks: arrayUnion(id) }, { merge: true });
    if (b.dataset.act === 'snooze') await setDoc(ref, { snoozed: { [id]: Date.now() + 7 * 86400e3 } }, { merge: true });
  } catch (err) {
    b.disabled = false;
    banner('Could not save: ' + (err.code || 'error'));
  }
});

// ---------- rendering ----------
let bannerNote = '';
function banner(text) { bannerNote = text; render(); setTimeout(() => { bannerNote = ''; render(); }, 6000); }

function render() {
  $('title').textContent = TABS[state.tab];
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
  state.now = Date.now();
  // Day theme on warm paper from 7:00 to 18:00, lamp-lit dark otherwise (Edmonton time).
  const hr = (new Date(state.now).getUTCHours() + 18) % 24;
  document.documentElement.dataset.theme = hr >= 7 && hr < 18 ? 'day' : 'night';
  document.querySelector('meta[name=theme-color]').content = hr >= 7 && hr < 18 ? '#f5eddf' : '#1f1a16';
  $('view').innerHTML = renderTab(state.tab, state);
  $('synced').textContent = 'Synced ' + lastSync(state.tab, state);
  const el = $('banner');
  const status = state.data.status;
  const text = bannerNote
    || (state.denied ? 'This account has no access to the data.' : '')
    || (status && (status.errors || []).length ? 'Last sync had a problem: ' + status.errors.join('; ') : '')
    || (!navigator.onLine ? 'Offline. Showing the last saved data.' : '');
  el.textContent = text;
  el.hidden = !text;
}
window.addEventListener('online', render);
window.addEventListener('offline', render);
