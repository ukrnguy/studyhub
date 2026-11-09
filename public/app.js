// StudyHub app shell. All data lives in Firestore under hub/{grades|agents|week|suggestions},
// written by the sync job. This page only reads it (plus a few light controls, added later).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, doc, onSnapshot }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

// Public project identifiers (not secrets). Access is enforced by sign-in + database rules.
const firebaseConfig = {
  apiKey: 'AIzaSyAqut4YaN9tIhoX0WqOqmx_BODGpR7XGa0',
  authDomain: 'studyhub-edae9.firebaseapp.com',
  projectId: 'studyhub-edae9',
  storageBucket: 'studyhub-edae9.firebasestorage.app',
  messagingSenderId: '212876516987',
  appId: '1:212876516987:web:53fbce36687df384900cde',
};

// Sign-in must run on the same domain as the app, or the phone drops the result.
// Firebase serves this site on both domains; always use the one that matches authDomain.
if (location.hostname === 'studyhub-edae9.web.app') {
  location.replace('https://studyhub-edae9.firebaseapp.com' + location.pathname + location.hash);
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const $ = (id) => document.getElementById(id);
const TABS = { grades: 'Grades', agents: 'Agents', week: 'Week', suggestions: 'Suggestions' };
const state = { tab: 'grades', data: {}, denied: false };
let unsubs = [];

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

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
    if (standalone) await signInWithRedirect(auth, provider);   // installed app: popups get lost
    else await signInWithPopup(auth, provider);
  } catch (err) {
    if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
      await signInWithRedirect(auth, provider).catch(showAuthError);
    } else {
      showAuthError(err);
    }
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
  for (const key of Object.keys(TABS)) {
    unsubs.push(onSnapshot(doc(db, 'hub', key), { includeMetadataChanges: true }, (snap) => {
      state.data[key] = snap.exists() ? snap.data() : null;
      state.fromCache = snap.metadata.fromCache;
      render();
    }, (err) => {
      if (err.code === 'permission-denied') state.denied = true;
      render();
    }));
  }
  render();
});

// ---------- navigation ----------
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  state.tab = b.dataset.tab;
  render();
}));

// ---------- rendering ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (iso) => {
  if (!iso) return 'never';
  const d = new Date(iso);
  return isNaN(d) ? 'never' : d.toLocaleString('en-CA', { timeZone: 'America/Edmonton', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const empty = (what) => `<p class="empty">No ${what} yet.<br>It appears here after the first sync.</p>`;

const views = {
  grades(d) {
    if (!d || !Array.isArray(d.courses) || !d.courses.length) return empty('grades');
    const gpa = typeof d.termGpa === 'number'
      ? `<div class="card row"><div><h2>Term GPA</h2><p class="muted">Target ${esc(d.target ?? 3.6)}</p></div>
         <div class="big ${d.termGpa >= (d.target ?? 3.6) ? 'good' : 'warn'}">${d.termGpa.toFixed(2)}</div></div>` : '';
    return gpa + d.courses.map((c) => `
      <div class="card">
        <div class="row"><h2>${esc(c.code)}</h2><div class="big">${c.current == null ? '–' : esc(c.current) + '%'}</div></div>
        <p class="muted">${esc(c.note || '')}</p>
        ${Array.isArray(c.needed) && c.needed.length ? `<table><tr><th>For grade</th><th>Final exam needed</th></tr>
          ${c.needed.map((n) => `<tr><td>${esc(n.grade)}</td><td>${esc(n.final)}</td></tr>`).join('')}</table>` : ''}
      </div>`).join('');
  },
  agents(d) {
    if (!d || !Array.isArray(d.agents) || !d.agents.length) return empty('agent runs');
    return d.agents.map((a) => `
      <div class="card">
        <div class="row"><h2>${esc(a.name)}</h2><span class="${a.status === 'ok' ? 'good' : a.status === 'paused' ? 'muted' : 'bad'}">${esc(a.status)}</span></div>
        <p class="muted">Last run ${esc(when(a.lastRun))} · next ${esc(when(a.nextRun))}</p>
        <p>${esc(a.latest || '')}</p>
      </div>`).join('');
  },
  week(d) {
    if (!d || !Array.isArray(d.days) || !d.days.length) return empty('week plan');
    return d.days.map((day) => `
      <div class="card"><h2>${esc(day.label)}</h2>
        <table>${(day.items || []).map((i) => `<tr><td>${esc(i.time)}</td><td>${esc(i.title)}</td></tr>`).join('')}</table>
      </div>`).join('');
  },
  suggestions(d) {
    if (!d || !Array.isArray(d.items) || !d.items.length) return empty('suggestions');
    return d.items.map((s) => `
      <div class="card">
        <h2>${esc(s.action)}</h2>
        <p class="muted">Evidence: ${esc(s.evidence)} · <a href="${esc(s.sourceUrl)}" target="_blank" rel="noopener">${esc(s.sourceTitle || 'source')}</a></p>
        <p>${esc(s.data || '')}</p>
      </div>`).join('');
  },
};

function render() {
  $('title').textContent = TABS[state.tab];
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
  for (const key of Object.keys(TABS)) {
    const el = $('view-' + key);
    el.hidden = key !== state.tab;
    if (key === state.tab) el.innerHTML = views[key](state.data[key]);
  }
  const d = state.data[state.tab];
  $('synced').textContent = 'Last sync: ' + when(d && d.updatedAt);
  const banner = $('banner');
  if (state.denied) {
    banner.textContent = 'This account has no access to the data yet.';
    banner.hidden = false;
  } else if (!navigator.onLine) {
    banner.textContent = 'Offline. Showing the last saved data.';
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}
window.addEventListener('online', render);
window.addEventListener('offline', render);
