// StudyHub app shell. All data lives in Firestore under hub/{grades|agents|week|suggestions},
// written by the sync job. This page only reads it (plus a few light controls, added later).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, doc, onSnapshot, setDoc, arrayUnion }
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
  unsubs.push(onSnapshot(doc(db, 'controls', 'state'), (snap) => { state.controls = snap.exists() ? snap.data() : {}; render(); }, () => {}));
  for (const key of [...Object.keys(TABS), 'patterns', 'status']) {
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

const pct = (v) => (v == null ? '–' : esc(v) + '%');
const views = {
  grades(d) {
    if (!d || !Array.isArray(d.courses) || !d.courses.length) return empty('grades');
    const gpa = typeof d.termGpa === 'number'
      ? `<div class="card"><div class="row"><div><h2>Term GPA (projected)</h2><p class="muted">Target ${esc(d.target)}</p></div>
         <div class="big ${d.termGpa >= d.target ? 'good' : 'warn'}">${d.termGpa.toFixed(2)}</div></div>
         <p class="muted">${esc(d.gpaNote || '')}</p></div>` : '';
    return gpa + d.courses.map((c) => `
      <div class="card">
        <div class="row"><h2>${esc(c.code)}</h2><div class="big">${pct(c.current)}</div></div>
        <p class="muted">${esc(c.note || '')}${c.canvasCurrent != null ? ` · Canvas shows ${esc(c.canvasCurrent)}%` : ''}</p>
        <table>${(c.components || []).map((k) => `<tr><td>${esc(k.name)} <span class="muted">${esc(k.weight)}% · ${esc(k.detail)}</span></td><td>${pct(k.pct)}</td></tr>`).join('')}</table>
        ${Array.isArray(c.needed) && c.needed.length ? `<table><tr><th>For grade</th><th>Needed on ${esc(c.neededOn)}</th></tr>
          ${c.needed.map((n) => `<tr><td>${esc(n.grade)}</td><td>${esc(n.final)}</td></tr>`).join('')}</table>` : ''}
        ${c.gate ? `<p class="warn">${esc(c.gate)}</p>` : ''}
      </div>`).join('') + `<p class="muted">${esc(d.scaleNote || '')}</p>`;
  },
  agents(d) {
    if (!d || !Array.isArray(d.agents) || !d.agents.length) return empty('agent runs');
    const want = (state.controls && state.controls.agents) || {};
    return d.agents.map((a) => {
      const paused = want[a.id] ? !!want[a.id].paused : a.paused;
      return `
      <div class="card">
        <div class="row"><h2>${esc(a.name)}</h2><span class="${paused ? 'muted' : a.status === 'ok' ? 'good' : 'bad'}">${paused ? 'paused' : esc(a.status)}</span></div>
        <p class="muted">Last run ${esc(when(a.lastRun))}${a.nextRun && !paused ? ` · next ${esc(when(a.nextRun))}` : ''}</p>
        <p class="pre">${esc(a.latest || '')}</p>
        ${a.controllable ? `<button class="ghost act" data-act="pause" data-id="${esc(a.id)}" data-paused="${paused ? '1' : ''}">${paused ? 'Resume' : 'Pause'}</button>` : ''}
      </div>`;
    }).join('');
  },
  week(d) {
    if (!d || !Array.isArray(d.days) || !d.days.length) return empty('week plan');
    const done = (state.controls && state.controls.doneTasks) || [];
    const p = state.data.patterns;
    const item = (i) => i.kind === 'task'
      ? `<tr><td>${esc(i.time)}</td><td>${done.includes(i.id) ? `<s>${esc(i.title)}</s>` : `${esc(i.title)} <button class="ghost act" data-act="done" data-id="${esc(i.id)}">Done</button>`}</td></tr>`
      : `<tr><td>${esc(i.time)}</td><td>${esc(i.title)}</td></tr>`;
    const overdue = (d.overdue || []).filter((t) => !done.includes(t.id));
    return (overdue.length ? `<div class="card"><h2 class="bad">Overdue (${overdue.length})</h2><table>${overdue.map((t) =>
        `<tr><td>${esc(t.due)}</td><td>${esc(t.title)} <button class="ghost act" data-act="done" data-id="${esc(t.id)}">Done</button></td></tr>`).join('')}</table></div>` : '')
      + d.days.map((day) => `
      <div class="card"><h2>${esc(day.label)}</h2>
        ${(day.items || []).length ? `<table>${day.items.map(item).join('')}</table>` : '<p class="muted">Nothing scheduled</p>'}
      </div>`).join('')
      + (p && p.overall ? `<div class="card"><h2>Hand-in timing (Canvas)</h2>
        <p class="muted">${esc(p.overall.count)} timed submissions · median ${esc(p.overall.medianMarginH)} h before the deadline</p>
        <table><tr><th>Course</th><th>Late / last hour / total</th></tr>
        ${(p.byCourse || []).map((c) => `<tr><td>${esc(c.course)}</td><td>${esc(c.late)} / ${esc(c.lastHour)} / ${esc(c.count)}</td></tr>`).join('')}</table>
        ${(p.lateItems || []).slice(0, 6).map((l) => `<p class="muted">${esc(l.course)} ${esc(l.name)}: ${esc(l.minutesLate)} min late</p>`).join('')}
      </div>` : '');
  },
  suggestions(d) {
    if (!d || !Array.isArray(d.items) || !d.items.length) return empty('suggestions');
    const snoozed = (state.controls && state.controls.snoozed) || {};
    return d.items.filter((s) => !(snoozed[s.id] > Date.now())).map((s) => `
      <div class="card">
        <h2>${esc(s.action)}</h2>
        <p class="muted">Evidence: ${esc(s.evidence)} · <a href="${esc(s.sourceUrl)}" target="_blank" rel="noopener">${esc(s.sourceTitle || 'source')}</a></p>
        <p>${esc(s.data || '')}</p>
        <button class="ghost act" data-act="snooze" data-id="${esc(s.id)}">Snooze 7 days</button>
      </div>`).join('');
  },
};

// Light controls only: pause/resume an agent, mark a task done, snooze a suggestion.
document.querySelector('main').addEventListener('click', async (e) => {
  const b = e.target.closest('button.act');
  if (!b) return;
  const ref = doc(db, 'controls', 'state');
  const id = b.dataset.id;
  b.disabled = true;
  try {
    if (b.dataset.act === 'pause') await setDoc(ref, { agents: { [id]: { paused: !b.dataset.paused } } }, { merge: true });
    if (b.dataset.act === 'done') await setDoc(ref, { doneTasks: arrayUnion(id) }, { merge: true });
    if (b.dataset.act === 'snooze') await setDoc(ref, { snoozed: { [id]: Date.now() + 7 * 86400e3 } }, { merge: true });
  } catch (err) {
    b.disabled = false;
    $('banner').textContent = 'Could not save: ' + (err.code || 'error');
    $('banner').hidden = false;
  }
});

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
  } else if (state.data.status && (state.data.status.errors || []).length) {
    banner.textContent = 'Last sync had a problem: ' + state.data.status.errors.join('; ');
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
