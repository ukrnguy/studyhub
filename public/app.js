// StudyHub app: sign-in, live data from Firestore, light controls, push alerts.
// Data is written by the sync job under hub/*. This page writes only controls/state and devices/*.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, doc, onSnapshot, setDoc, arrayUnion }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { mount } from './ui.js';
import { share } from './clock.js';

// Public project identifiers (not secrets). Access is enforced by sign-in + database rules.
const firebaseConfig = {
  apiKey: 'AIzaSyAqut4YaN9tIhoX0WqOqmx_BODGpR7XGa0',
  // Sign-in runs on whichever of the two addresses the app was opened from, so it never depends on the other one being reachable.
  authDomain: location.hostname === 'studyhub-edae9.web.app' ? 'studyhub-edae9.web.app' : 'studyhub-edae9.firebaseapp.com',
  projectId: 'studyhub-edae9',
  storageBucket: 'studyhub-edae9.firebasestorage.app',
  messagingSenderId: '212876516987',
  appId: '1:212876516987:web:53fbce36687df384900cde',
};
const VAPID_KEY = 'BJGHAUYzR-W_vD_fPqM9oa7itH7GCM3glT_KmMMMF48xdh6y9sluY-gN4hyo5XJ-Y7s2w2TqUB8Yqrk0buoofEg';

// Sign-in must run on the same domain as the app, or the phone drops the result.
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const $ = (id) => document.getElementById(id);
const state = { tab: 'home', data: {}, controls: {}, denied: false, canAlert: false };
let unsubs = [];

const swReady = 'serviceWorker' in navigator ? navigator.serviceWorker.register('/sw.js').catch(() => null) : Promise.resolve(null);
// Updates reach an app left open in the background: check for a new version whenever it comes to the front,
// and reload once when the new service worker takes over.
if ('serviceWorker' in navigator) {
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading && !document.body.classList.contains('focus') && !document.body.classList.contains('ascent') && !document.body.classList.contains('fm') && !document.body.classList.contains('mt')) { reloading = true; location.reload(); } });
  const check = () => swReady.then((r) => r && r.update()).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 30 * 60e3);
}
const alertsPossible = () => 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
state.canAlert = alertsPossible() && Notification.permission === 'default';

// ---------- sign-in ----------
const OWNER = 'zakharo1@ualberta.ca';
const standalone = window.matchMedia('(display-mode: standalone)').matches;
const showAuthError = (err) => {
  if (!err || err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
  $('gate-msg').textContent = 'Sign-in failed: ' + (err.code || err.message || 'unknown error');
};
$('signin').addEventListener('click', async () => {
  const provider = new GoogleAuthProvider();
  // Ask Google for the university account by name, and only show ualberta.ca accounts in the chooser.
  provider.setCustomParameters({ prompt: 'select_account', login_hint: OWNER, hd: 'ualberta.ca' });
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

onAuthStateChanged(auth, (user) => {
  unsubs.forEach((u) => u());
  unsubs = [];
  state.data = {};
  state.denied = false;
  $('gate').hidden = !!user;
  $('app').hidden = !user;
  if (!user) return;
  // A different Google account is signed out at once, with a message saying which account to pick.
  if ((user.email || '').toLowerCase() !== OWNER) {
    const was = user.email || 'another account';
    signOut(auth).then(() => { $('gate-msg').textContent = `That was ${was}. Tap Sign in and choose ${OWNER}.`; });
    return;
  }
  state.email = user.email || '';
  ui.enter('Vlad');
  unsubs.push(onSnapshot(doc(db, 'controls', 'state'), { includeMetadataChanges: true }, (snap) => { state.controls = snap.exists() ? snap.data() : {}; state.gotControls = true; ui.syncClock(!snap.metadata.fromCache); render(); }, () => {}));
  for (const key of ['grades', 'agents', 'week', 'suggestions', 'patterns', 'status', 'alerts', 'sessions', 'quiz', 'aurora', 'health', 'torque', 'deck', 'finals', 'midterm', 'cold']) {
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

// ---------- light controls ----------
async function act(b) {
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
    if (b.dataset.act === 'done') await setDoc(ref, doneUpdate(id), { merge: true });
    if (b.dataset.act === 'cold') { await setDoc(ref, { cs: { off: id === 'off' } }, { merge: true }); banner(id === 'off' ? 'Cold Start is off. The longer review blocks come back at the next sync.' : 'Cold Start is on again from the next sync.'); }
    if (b.dataset.act === 'daymode') { await setDoc(ref, { dayMode: id }, { merge: true }); banner(id === 'clock' ? 'Back to set times. The plan follows at the next sync.' : 'Your day is a list in order now.'); }
    if (b.dataset.act === 'rest') await setDoc(ref, { rest: { [id]: !b.dataset.on } }, { merge: true });
    if (b.dataset.act === 'dismiss') { await setDoc(ref, { dismissed: { [id]: { at: Date.now(), err: b.dataset.err || '' } } }, { merge: true }); banner('Cleared. It stays cleared unless a new error is logged for that topic.'); }
    if (b.dataset.act === 'mock') { await setDoc(ref, { mock: { [id]: arrayUnion(Date.now()) } }, { merge: true }); b.disabled = false; banner('Logged one timed past exam for ' + id + '.'); }
    if (b.dataset.act === 'opens') { await setDoc(ref, { opensOn: { [id]: b.dataset.date || null } }, { merge: true }); banner(b.dataset.date ? `Moved: nothing planned before ${b.dataset.date}. The plan updates at the next sync.` : 'Cleared.'); }
    if (b.dataset.act === 'snooze') await setDoc(ref, { snoozed: { [id]: Date.now() + (Number(b.dataset.days) || 7) * 86400e3 } }, { merge: true });
  } catch (err) {
    b.disabled = false;
    banner('Could not save: ' + (err.code || 'error'));
  }
}

// Marking something done. A part of a split to-do (id "task~minute") marks only that part; the Todoist task closes
// only when no other part of it is still open in the plan.
function doneUpdate(id) {
  const at = Date.now();
  if (id.startsWith('rv-')) return { reviewed: { [id]: at }, revLog: { [id]: arrayUnion(at) }, doneAt: { [id]: at } };
  if (!id.includes('~')) return { doneTasks: arrayUnion(id), doneAt: { [id]: at } };
  const base = id.split('~')[0], marked = (state.controls && state.controls.doneAt) || {};
  const open = ((state.data.week || {}).days || []).flatMap((d) => d.items || []).filter((i) => i.id && i.id !== id && i.id.split('~')[0] === base && i.id.includes('~') && !marked[i.id] && (i.end || 0) > at - 12 * 3600e3);
  return open.length ? { doneAt: { [id]: at } } : { doneTasks: arrayUnion(base), doneAt: { [id]: at, [base]: at } };
}

// A finished focus timer: the minutes are the evidence behind the streak and the stats.
// The minutes and the end of the shared clock go in one write, so the other device never sees one without the other.
async function logFocus(entries, doneId, next = null) {
  const ref = doc(db, 'controls', 'state'), min = entries.reduce((n, e) => n + e.m, 0);
  try {
    await setDoc(ref, { focusLog: arrayUnion(...entries), focusNow: next ? share(next) : null }, { merge: true });
    if (doneId) await setDoc(ref, doneUpdate(doneId), { merge: true });
    banner(`Saved: ${min} min on ${entries[0].t}${doneId ? ', marked done' : ''}.`);
  } catch (err) { banner('Could not save: ' + (err.code || 'error')); }
}

// Time spent in Finals Mode, saved quietly as a focus-log entry so it counts toward study time.
function logTime(entry) { return setDoc(doc(db, 'controls', 'state'), { focusLog: arrayUnion(entry) }, { merge: true }).catch(() => {}); }

async function saveDrop(list) {
  try { await setDoc(doc(db, 'controls', 'state'), { dropLog: arrayUnion(...list) }, { merge: true }); } catch (err) { banner('Could not save: ' + (err.code || 'error')); }
}
async function saveQuiz(res, checkId) {
  // A finished lecture check also counts as a finished block (streak), without closing anything in Todoist.
  try { await setDoc(doc(db, 'controls', 'state'), checkId ? { quiz: res, doneAt: { [checkId]: Date.now() }, ...(checkId.startsWith('rv-') ? { reviewed: { [checkId]: Date.now() } } : {}) } : { quiz: res }, { merge: true }); } catch (err) { banner('Could not save: ' + (err.code || 'error')); }
}

// The type he gave a topic himself; it wins over the label its lecture came with.
function saveKind(k, kind) { return setDoc(doc(db, 'controls', 'state'), { kinds: { [k]: [kind] } }, { merge: true }).catch((err) => banner('Could not save: ' + (err.code || 'error'))); }

async function saveAttend(id, v) {
  try { await setDoc(doc(db, 'controls', 'state'), { attend: { [id]: { v, at: Date.now() } } }, { merge: true }); } catch (err) { banner('Could not save: ' + (err.code || 'error')); }
}

// Torque's charge and month, for the sync's context note (written only when it changes).
function savePerfect(k, n) { setDoc(doc(db, 'controls', 'state'), { perfect: { [k]: n } }, { merge: true }).catch(() => {}); }
// A find or joke he said: { [id]: { at, v, tag, kind } }, merged into the ones before.
function saveVoice(id, rec) { setDoc(doc(db, 'controls', 'state'), { tqSaid: { [id]: rec } }, { merge: true }).catch(() => {}); }
// Torque's neglected-course warning: when it was said for a course, and the block he added from it (null once undone).
function saveNeglect(code, rec) { return setDoc(doc(db, 'controls', 'state'), { neglect: { [code]: rec } }, { merge: true }).catch((err) => banner('Could not save: ' + (err.code || 'error'))); }
// The semester story: which scenes were watched, whether one is waiting, and the few choices made in it.
function saveStory(patch) { return setDoc(doc(db, 'controls', 'state'), { story: patch }, { merge: true }).catch((err) => banner('Could not save: ' + (err.code || 'error'))); }
function saveTorque(t) { setDoc(doc(db, 'controls', 'state'), { tq: { ...t, at: Date.now() } }, { merge: true }).catch(() => {}); }

// Ascent: best height per mode (only ever raised), the card boxes and the last mode played. Nothing else.
async function saveRecall(mode, km, boxes) {
  const stored = ((((state.controls || {}).recall) || {}).best || {})[mode] || 0;
  const recall = { boxes: boxes || {}, last: mode };
  if (typeof km === 'number' && km > stored) recall.best = { [mode]: km };
  try { await setDoc(doc(db, 'controls', 'state'), { recall }, { merge: true }); return true; } catch (err) { banner('Could not save: ' + (err.code || 'error')); return false; }
}

// Finals Mode: question verdicts, the running timed exam and filed reports. A filed report also counts as a timed past exam.
function saveFinals(patch, extra) {
  const data = { fm: { ...patch } };
  if (extra) { data.fm.runs = arrayUnion(extra.run); data.mock = { [extra.course]: arrayUnion(extra.run.at) }; }
  return setDoc(doc(db, 'controls', 'state'), data, { merge: true }).catch((err) => { banner('Could not save: ' + (err.code || 'error')); throw err; });
}

// Midterm mode: dates and topics he set, the timed run in progress, and what each session scored. doneId: the session it finishes.
function saveMidterm(patch, doneId) {
  return setDoc(doc(db, 'controls', 'state'), { mt: patch, ...(doneId ? { doneAt: { [doneId]: Date.now() } } : {}) }, { merge: true }).catch((err) => banner('Could not save: ' + (err.code || 'error')));
}

// Cold Start: the set in progress, each finished set's first tries, and the switch that turns it off. quiz: answers for the reviews.
function saveCold(patch, doneId, quiz = {}) {
  return setDoc(doc(db, 'controls', 'state'), { cs: patch, ...(Object.keys(quiz).length ? { quiz } : {}), ...(doneId ? { doneAt: { [doneId]: Date.now() } } : {}) }, { merge: true }).catch((err) => banner('Could not save: ' + (err.code || 'error')));
}

// The running timer is mirrored to the database: the other device shows the same clock, and the sync can send a
// "still working?" alert when the app is closed.
function focusNow(f) { setDoc(doc(db, 'controls', 'state'), { focusNow: f ? share(f) : null }, { merge: true }).catch(() => {}); }

const ui = mount(state, { act, logFocus, saveQuiz, saveKind, saveDrop, saveAttend, saveRecall, saveFinals, saveMidterm, saveCold, logTime, config: firebaseConfig, saveTorque, saveVoice, saveNeglect, savePerfect, saveStory, focusNow, enableAlerts, signOut: () => signOut(auth) });
function render() { ui.render(); }
function banner(text) { ui.banner(text); }
