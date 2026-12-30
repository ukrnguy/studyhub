// Finals Mode: the whole app switches into an operations console for the finals.
// Screens: war room, briefing, question (review, solve, check, full marks), timed run, debrief.
import { setTex, texReady } from '../ascent/tex.js';
import * as C from './core.js';
import { earnings } from '../rewards.js';
import { idleGuard, stillCard, creditMs, LIMITS, clock as hhmm } from '../idle.js';

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'on') n.addEventListener('click', v);
    else if (k === 'tex') setTex(n, v);
    else if (k === 'style') n.style.cssText = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  return n;
};
const btn = (label, on, cls = 'fm-btn', attrs = {}) => el('button', { class: cls, type: 'button', on, ...attrs }, label);
// Where else a question has appeared on real finals (content: q.from for drills, q.seen for the rest).
const seenN = (q) => (q.seen ? q.seen.length : 0) + 1;
const prov = (q) => (q.from || (q.seen && q.seen.length)
  ? el('p', { class: 'fm-seen' }, el('b', {}, q.from ? `From the ${q.from}` : `Seen in ${seenN(q)} exams`), q.seen && q.seen.length ? el('span', {}, `${q.from ? 'also' : 'also on'}: ${q.seen.join(' · ')}`) : null)
  : null);
// Figures (statics, diagrams): q.fig is one path or a list, relative to /finals/. Tap to open full size.
// q.solFig works the same way but is shown only with the worked solution (drawn answers such as Lewis structures).
const figUrl = (f) => new URL(f, import.meta.url).href;
const figs = (q, key = 'fig') => (q[key] ? [].concat(q[key]).map((f) => el('a', { class: 'fm-figlink', href: figUrl(f), target: '_blank', rel: 'noopener' }, el('img', { class: 'fm-fig', src: figUrl(f), alt: q.figAlt || `Figure for question ${q.n}`, loading: 'lazy' }))) : null);
// Question body: text, then q.code (a script shown as written, ENCMP 100), the figures, then q.choices for multiple choice.
// A choice question with a key (C.isMC) gets option buttons instead of a printed list. o.mode: 'show' (read only),
// 'pick' (tap to choose, o.onPick(i, box)) or 'reveal' (correct option and o.pick marked). Packs whose options are code
// (p.codeChoices) keep them in the code font, as written.
const body = (q, p, o) => [el('p', { class: q.choices ? 'fm-tex fm-pw' : 'fm-tex', tex: q.q }), q.code ? el('pre', { class: 'fm-code' }, q.code) : null, ...(figs(q) || []),
  q.choices ? (C.isMC(q) ? opts(q, p, o || {}) : el('ol', { class: 'fm-choices', type: 'a' }, q.choices.map((c) => el('li', {}, el('pre', {}, c))))) : null];
function opts(q, p, o) {
  const mode = o.mode || 'show', key = C.mcKey(q), code = !!(p && p.codeChoices), pick = Number.isInteger(o.pick) ? o.pick : null;
  const box = el('div', { class: `fm-opts m-${mode}`, role: mode === 'pick' ? 'radiogroup' : 'list', 'aria-label': `Options for question ${q.n}` });
  q.choices.forEach((c, i) => {
    const st = mode === 'reveal' ? (i === key ? 'hit' : i === pick ? 'miss' : 'dim') : i === pick ? 'sel' : '';
    const a = { class: `fm-opt ${st}`, 'data-i': i };
    if (mode === 'pick') Object.assign(a, { type: 'button', role: 'radio', 'aria-checked': i === pick ? 'true' : 'false', on: () => o.onPick(i, box) });
    else a.role = 'listitem';
    box.append(el(mode === 'pick' ? 'button' : 'div', a,
      el('b', { class: 'fm-ol' }, C.mcLabel(q, i)),
      el('span', { class: 'fm-oc' }, code ? el('pre', {}, c) : el('span', { class: 'fm-tex', tex: c })),
      mode === 'reveal' && (i === key || i === pick) ? el('small', { class: 'fm-otag' }, i === key ? (i === pick ? 'Your pick · correct' : 'Correct') : 'Your pick') : null));
  });
  return box;
}
// In-place updates, so a tap does not repaint the page (which would restart every panel's entrance).
function markPick(box, i) {
  for (const b of box.children) {
    const on = Number(b.dataset.i) === i;
    b.classList.toggle('sel', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    if (on) { b.classList.remove('just'); void b.offsetWidth; b.classList.add('just'); }
  }
}
function revealIn(box, q, pick) {
  const key = C.mcKey(q);
  box.classList.replace('m-pick', 'm-reveal'); box.classList.add('go', pick === key ? 'won' : 'lost');
  for (const b of box.children) {
    const i = Number(b.dataset.i);
    b.disabled = true; b.classList.remove('sel', 'just'); b.classList.add(i === key ? 'hit' : i === pick ? 'miss' : 'dim');
  }
}
const sheetOf = (p) => (p.sheet ? el('details', { class: 'fm-formulas' }, el('summary', {}, p.sheetTitle || 'Formula sheet given on the exam'), el('a', { class: 'fm-figlink', href: figUrl(p.sheet), target: '_blank', rel: 'noopener' }, el('img', { class: 'fm-fig', src: figUrl(p.sheet), alt: 'Formula sheet', loading: 'lazy' }))) : null);
const panel = (title, code, ...body) => el('section', { class: 'fm-panel' }, el('header', {}, el('h3', {}, title), code ? el('span', {}, code) : null), el('div', { class: 'fm-in' }, ...body));
const st0 = (score, q) => score >= q.marks;
const STATE = { open: 'Untouched', lost: 'Marks lost', assisted: 'Full, with hints', secured: 'Secured' };

export function openFinals({ getState, save, onExit, config, reduced, logTime }) {
  const root = el('div', { id: 'fm', role: 'dialog', 'aria-label': 'Finals Mode' });
  const page = el('div', { class: 'fm-page' });
  const toastEl = el('p', { class: 'fm-toast', role: 'status', hidden: true });
  root.append(el('div', { class: 'fm-grid', 'aria-hidden': 'true' }), page, toastEl);
  document.body.appendChild(root);

  let enter = true, view = { name: 'war', course: null }, n = 1, work = null, timer = 0, toastT = 0, dead = false, seen = '';
  const S = () => getState();
  const packs = () => ((S().data.finals || {}).packs) || [];
  const fm = () => (S().controls || {}).fm || {};
  const over = {};                                   // answers locked here and not yet echoed back by the database
  const recs = (id) => {
    const base = (fm().q || {})[id] || {}, mine = over[id];
    if (!mine) return base;
    const out = { ...base };
    for (const [k, v] of Object.entries(mine)) if (!out[k] || (out[k].at || 0) < v.at) out[k] = v;
    return out;
  };
  // Upcoming exams first, then finished ones that have practice papers on file (the server drops a final once its day has passed,
  // so the schedule is also published with the papers).
  const finals = () => {
    const now = Date.now(), by = new Map();
    for (const f of [...((S().data.finals || {}).exams || []), ...(((S().data.week || {}).finals) || [])]) by.set(f.code, { ...(by.get(f.code) || {}), ...f });
    const all = [...by.values()].map((f) => ({ ...f, done: C.examOver(f, now) }));
    const by2 = (a, b) => a.date.localeCompare(b.date);
    return [...all.filter((f) => !f.done).sort(by2), ...all.filter((f) => f.done && packFor(f.code).length).sort(by2)];
  };
  const packFor = (course) => packs().filter((p) => p.course === course);
  const packById = (id) => packs().find((p) => p.id === id);

  // Study time: minutes spent working in Finals Mode are logged like a focus block, so they count in the study stats.
  // The idle guard decides what counts: time within 5 minutes of the last tap, key or scroll; while a question is being
  // solved on paper 20 minutes (45 during a live timed run), then a "Still studying?" card. No answer in 3 minutes and
  // the time stops counting at the moment it asked. A hidden page earns nothing, and one session earns at most 3 hours.
  let acc = 0, lastBeat = Date.now(), began = Date.now(), finished = 0, sess = 0, capped = false;
  const onPaper = () => (view.name === 'q' && work && (work.phase === 'solve' || work.phase === 'check')) || (view.name === 'run' && fm().run && !fm().run.stop);
  const allowNow = () => (view.name === 'run' && fm().run && !fm().run.stop ? LIMITS.exam : onPaper() ? LIMITS.paper : LIMITS.quiet);
  const ask = stillCard();
  const guard = idleGuard({
    allow: allowNow,
    onAsk: () => { if (!capped) ask.show('Still studying?', `No taps for ${Math.round(allowNow() / 60e3)} min. Time stops counting in 3 min.`, 'Yes, still studying'); },
    onStop: (at) => { if (!capped) ask.show('Time stopped counting', `Nothing since ${hhmm(at)}, so that time isn't saved. Tap anywhere to pick up again.`, "I'm back"); },
    onBack: (gap) => { if (capped) return; ask.hide(); if (gap && !dead) { acc += gap; sess += gap; } },
  });
  function beat(hidden = document.hidden) {
    const now = Date.now(), from = lastBeat; lastBeat = now;
    if (dead || capped) return;
    const add = creditMs(from, now, { lastInput: guard.last, allow: allowNow(), hidden });
    acc += add; sess += add;
    guard.check();
    if (sess >= LIMITS.cap) {
      flushTime(); capped = true;
      ask.show('3 hours in one sitting', "That's the most one Finals session counts. Take a break, then start a fresh session.", 'Start a fresh session', () => { capped = false; sess = 0; lastBeat = Date.now(); began = Date.now(); guard.touch(); });
      return;
    }
    if (acc >= 5 * 60e3) flushTime();
  }
  function flushTime() {
    const m = Math.floor(acc / 60e3);
    if (m < 1 || !logTime) return;
    acc -= m * 60e3;
    const f = finished ? 1 : 0; finished = 0;
    logTime({ s: began, m, p: 0, c: view.course || '', t: 'Finals Mode', f });
    began = Date.now();
  }
  // Going hidden: the stretch since the last beat was still on screen; then nothing counts until the page is back.
  const onHide = () => { if (document.hidden) { beat(false); flushTime(); } else lastBeat = Date.now(); };
  const onPageHide = () => { beat(false); flushTime(); };
  document.addEventListener('visibilitychange', onHide); window.addEventListener('pagehide', onPageHide);

  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 4200); }
  async function put(patch, extra) { try { await save(patch, extra); return true; } catch (e) { toast('Could not save: ' + (e.code || 'error')); return false; } }

  // Rank and chain are derived from every saved answer, across all mocks.
  const everyPack = () => packs().map((p) => ({ pack: p, recs: recs(p.id) }));
  const xpNow = () => C.xpTotal(everyPack(), fm().runs || []);
  const chainNow = () => C.chainOf(everyPack().flatMap(({ pack, recs: r }) => pack.questions.map((q) => ({ q, rec: r[q.id] }))));
  const stampsNow = () => [...everyPack().flatMap(({ recs: r }) => Object.values(r).map((x) => x && x.at)), ...(fm().runs || []).map((x) => x.at)];
  const loggedMin = () => ((S().controls || {}).focusLog || []).filter((e) => e && e.t === 'Finals Mode').reduce((n, e) => n + (e.m || 0), 0);
  // One-time catch-up for answers locked before minutes were tracked properly (estimated from the lock times).
  let caught = false;
  function catchUp() {
    if (caught || !logTime || !S().gotControls || !packs().length || fm().bf) return;
    caught = true;
    const plan = C.backfillPlan(stampsNow(), ((S().controls || {}).focusLog || []));
    for (const e of plan) logTime(e);
    put({ bf: Date.now() });
    if (plan.length) toast(`Added ${plan.reduce((n, e) => n + e.m, 0)} min of earlier work to your study time.`);
  }

  function go(next, push = true) {
    view = { course: view.course, ...next };
    if (push) history.pushState({ fm: view, n: ++n }, '');
    enter = true; paint(); root.scrollTop = 0;
  }
  const swap = (next) => { view = next; history.replaceState({ fm: view, n }, ''); enter = true; paint(); root.scrollTop = 0; };
  const onPop = (e) => { if (e.state && e.state.fm) { view = e.state.fm; n = e.state.n; enter = true; paint(); } else leave(false); };
  window.addEventListener('popstate', onPop);
  const onKey = (e) => { if (e.key === 'Escape') { if (view.name === 'war') leave(true); else history.back(); } };
  window.addEventListener('keydown', onKey);
  history.pushState({ fm: view, n }, '');

  function leave(rewind) {
    if (dead) return;
    beat(); flushTime(); dead = true; clearInterval(timer);
    document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onPageHide);
    guard.stop(); ask.hide();
    window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey);
    if (rewind) history.go(-n);                              // drop the entries this mode added
    root.classList.remove('on');
    setTimeout(() => root.remove(), reduced ? 0 : 350);
    onExit();
  }

  function top(label, back) {
    return el('div', { class: 'fm-top' },
      back ? btn('‹ Back', () => history.back(), 'fm-chip') : el('span', { class: 'fm-live' }, el('i', {}), 'Finals mode'),
      el('span', { class: 'fm-where' }, label),
      btn('Exit', () => leave(true), 'fm-chip'));
  }
  function countdownEl(target) {
    const box = el('div', { class: 'fm-count', 'data-target': target });
    for (const k of ['days', 'hrs', 'min', 'sec']) box.append(el('div', {}, el('b', {}, '00'), el('span', {}, k)));
    return box;
  }
  function tick() {
    const now = Date.now(); beat();
    for (const box of page.querySelectorAll('.fm-count')) {
      const c = C.countdown(Number(box.dataset.target), now);
      [c.d, c.h, c.m, c.s].forEach((v, i) => { box.children[i].firstChild.textContent = String(v).padStart(2, '0'); });
    }
    for (const t of page.querySelectorAll('[data-deadline]')) {
      const ms = Number(t.dataset.deadline) - now; t.textContent = C.clock(ms); t.classList.toggle('over', ms <= 0);
    }
    for (const t of page.querySelectorAll('[data-since]')) t.textContent = C.clock(now - Number(t.dataset.since));
  }

  // ---------- war room ----------
  function rankStrip() {
    const rk = C.rankOf(xpNow()), chain = chainNow(), streak = C.streakDays(stampsNow(), Date.now()), mins = loggedMin();
    const h = Math.floor(mins / 60), m = mins % 60;
    return el('section', { class: 'fm-strip', 'aria-label': 'Operator status' },
      el('div', { class: 'fm-badge', 'aria-hidden': 'true' }, el('b', {}, String(rk.i + 1))),
      el('div', { class: 'fm-rk' }, el('small', {}, `${rk.xp} XP`), el('strong', {}, rk.name), el('i', {}, el('u', { style: `width:${rk.pct}%` })), el('em', {}, rk.next ? `${rk.toNext} XP to ${rk.next}` : 'Top level')),
      el('div', { class: 'fm-kv' },
        el('span', { class: chain >= 2 ? 'hot' : '' }, el('small', {}, 'Chain'), `×${chain}`),
        el('span', { class: streak >= 2 ? 'hot' : '' }, el('small', {}, 'Streak'), `${streak} d`),
        el('span', {}, el('small', {}, 'Logged'), h ? `${h} h ${m} m` : `${m} m`)));
  }
  function ring(pct) {
    const NS = 'http://www.w3.org/2000/svg', R = 52, L = 2 * Math.PI * R;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 120 120'); svg.setAttribute('class', 'fm-ring'); svg.setAttribute('aria-hidden', 'true');
    for (const cls of ['ticks', 'track', 'val']) {
      const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', 60); c.setAttribute('cy', 60); c.setAttribute('r', cls === 'ticks' ? 58 : R); c.setAttribute('class', cls);
      if (cls === 'val') { c.style.strokeDasharray = L; c.style.strokeDashoffset = L * (1 - pct / 100); c.style.setProperty('--from', L); }
      svg.append(c);
    }
    return el('div', { class: 'fm-ringbox' }, svg, el('div', {}, el('b', {}, String(pct)), el('span', {}, 'of 100 secured')));
  }
  function markMap(pack, r) {
    return el('div', { class: 'fm-map' }, pack.questions.map((q) => {
      const st = C.qState(q, r[q.id]);
      return el('button', { class: `fm-seg s-${st}`, type: 'button', title: `Q${q.n} ${q.topic}: ${STATE[st]}`, 'aria-label': `Question ${q.n}, ${q.marks} marks, ${STATE[st]}`, on: () => openQ(pack, q) }, el('span', {}, q.n), el('small', {}, `${q.marks} pt`));
    }));
  }
  function war() {
    const list = finals();
    if (!list.length) return [top('War room'), el('p', { class: 'fm-empty' }, S().data.week ? 'No finals ahead. Stand down.' : 'Loading the exam schedule…')];
    const f = list.find((x) => x.code === view.course) || list[0];
    view.course = f.code;
    const left = C.daysLeft(f.date, Date.now()), mine = packFor(f.code);
    if (f.done) return [top('War room'), el('div', { class: 'fm-rail', role: 'tablist' }, list.map(railTab(f))), ...mission(f, mine, list)];
    // The active mock: the one picked, else the first that is not fully secured, else the newest.
    const pack = mine.find((p) => p.id === view.pack) || mine.find((p) => !C.packStats(p, recs(p.id)).allSecured) || mine[mine.length - 1];
    const sisterSecured = !!pack && pack.kind !== 'drill' && mine.some((p) => p.kind !== 'drill' && p.id !== pack.id && C.packStats(p, recs(p.id)).allSecured);
    const r = pack ? recs(pack.id) : {}, st = pack ? C.packStats(pack, r) : null;
    const run = fm().run;

    const rail = el('div', { class: 'fm-rail', role: 'tablist' }, list.map(railTab(f)));
    const hero = el('section', { class: 'fm-hero' },
      el('div', { class: 'fm-heroL' },
        el('p', { class: 'fm-k' }, `Target · ${f.code} final`),
        el('h1', {}, left === 0 ? 'Today' : `${left} day${left === 1 ? '' : 's'} out`),
        countdownEl(C.examAt(f)),
        el('p', { class: 'fm-sub' }, `${new Date(f.date + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })} · ${f.start} · ${f.hours} h · ${f.place}`)),
      pack ? ring(Math.round((st.secured / st.total) * 100)) : null);

    const colA = [], colB = [];
    if (run && packById(run.p)) {
      const p = packById(run.p);
      colA.push(btn([el('span', {}, el('small', {}, run.stop ? 'Run waiting to be marked' : 'Timed run in progress'), el('strong', {}, p.title)), el('em', {}, '›››')], () => go({ name: 'run', pack: p.id }), 'fm-order hot'));
    }
    if (pack) {
      const nx = C.nextQuestion(pack, r);
      if (!st.attempted && sisterSecured && !run) colA.push(btn([el('span', {}, el('small', {}, 'You have already worked a full mock'), el('strong', {}, `Run Mock ${pack.n} cold, against the clock`), el('small', {}, 'Learn mode stays open if you want it')), el('em', {}, '›››')], () => go({ name: 'brief', pack: pack.id }), 'fm-order hot'));
      colA.push(nx
        ? btn([el('span', {}, el('small', {}, st.attempted ? 'Next move' : 'First move'), el('strong', {}, `Q${nx.n} · ${nx.topic}`), el('small', {}, `${nx.marks} marks · ${STATE[C.qState(nx, r[nx.id])]}`)), el('em', {}, '›››')], () => openQ(pack, nx), 'fm-order')
        : btn([el('span', {}, el('small', {}, 'Every mark secured'), el('strong', {}, 'Run it against the clock')), el('em', {}, '›››')], () => go({ name: 'brief', pack: pack.id }), 'fm-order'));
      if (pack.diag) colA.push(diagPanel(pack, r));
      colA.push(panel(`The ${pack.total}`, `${st.banked} banked · ${st.secured} secured`, markMap(pack, r),
        el('div', { class: 'fm-legend' }, Object.entries(STATE).map(([k, v]) => el('span', { class: `s-${k}` }, el('i', {}), v)))));
      colA.push(panel('Operations', `${mine.length} loaded`, mine.map((p) => {
        const s = C.packStats(p, recs(p.id));
        return btn([el('span', {}, el('small', {}, `${p.code} · ${p.minutes} min`), el('strong', {}, p.title)), el('em', {}, `${s.secured}/${s.total}`)], () => go({ name: 'brief', pack: p.id }), 'fm-row');
      })));
      colB.push(panel('Where the marks are', 'Most to gain first', el('ul', { class: 'fm-topics' }, C.topicStats(pack, r).map((t) => el('li', {}, el('button', { type: 'button', on: () => openQ(pack, pack.questions.find((q) => q.id === (t.open || t.first))) },
        el('span', {}, t.topic), el('b', {}, `${t.got}/${t.marks}`), el('i', {}, el('u', { style: `width:${(t.got / t.marks) * 100}%` }))))))));
      const mist = mine.flatMap((p) => C.mistakeLog(p, recs(p.id), 8).map((x) => ({ ...x, p }))).sort((a, b) => b.count - a.count).slice(0, 6);
      if (mist.length) colB.push(panel('Mistake log', `${mist.length} repeat lines`, el('ul', { class: 'fm-mist' }, mist.map((x) => el('li', {}, el('button', { type: 'button', on: () => openQ(x.p, x.q) },
        el('b', {}, `Q${x.q.n}`), el('span', { class: 'fm-tex', tex: x.line.t }), el('em', {}, `lost ${x.count}×${x.now ? ' · open' : ''}`)))))));
      const pace = C.paceStats(pack, r);
      if (pace.rows.length) colB.push(panel('Pace', `${C.fmtSec(pace.total)} on this mock`, el('p', { class: 'fm-sub' }, `${pace.fast} inside par · ${pace.slow} well over. Par = the exam clock share of its marks.`),
        el('ul', { class: 'fm-pace' }, pace.rows.slice(0, 6).map((x) => el('li', {}, el('button', { type: 'button', on: () => openQ(pack, x.q) },
          el('b', {}, `Q${x.q.n}`), el('span', {}, x.q.topic), el('i', { class: x.sec <= x.par ? 'ok' : x.sec > x.par * 1.5 ? 'bad' : '' }, el('u', { style: `width:${Math.min(100, (x.sec / (x.par * 3)) * 100)}%` }), el('s', { style: `left:${100 / 3}%` })), el('em', {}, C.fmtSec(x.sec))))))));
      const runs = (fm().runs || []).filter((x) => mine.some((p) => p.id === x.p));
      if (runs.length) colB.push(panel('Timed results', `${runs.length} run${runs.length === 1 ? '' : 's'}`, el('div', { class: 'fm-bars' }, runs.slice(-8).map((x) => el('div', {}, el('i', { style: `height:${x.score}%` }), el('b', {}, String(x.score)))))));
    } else {
      colA.push(panel('No mock loaded', f.code, el('p', {}, S().data.finals === undefined ? 'Loading mocks…' : `No practice exam is loaded for ${f.code} yet. MATH 100 comes first.`)));
    }
    const topics = (f.map || []).filter((m) => m.state !== 'ready').slice(0, 5);
    if (!pack && topics.length) colA.push(panel('Weak points', `${(f.map || []).filter((m) => m.state !== 'ready').length} open`, el('ul', { class: 'fm-list' }, topics.map((m) => el('li', {}, m.t)))));
    const intel = ((S().data.finals || {}).intel || {})[f.code];
    if (intel) colB.unshift(intelPanel(intel, mine));
    colB.push(panel('Campaign', `To ${f.code}`, el('ol', { class: 'fm-plan' }, C.campaign(f.date, Date.now()).map((d) => el('li', { class: `${d.today ? 'now' : ''}${d.left === 0 ? ' zero' : ''}` }, el('b', {}, d.label), el('span', {}, pack ? d.order : d.left === 0 ? 'Exam day' : 'Review topics'))))));
    colB.push(panel('Exam sequence', `${list.length} targets`, el('ul', { class: 'fm-seq' }, list.map((x) => el('li', { class: `${x.code === f.code ? 'on' : ''}${x.done ? ' done' : ''}` }, el('b', {}, new Date(x.date + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })), el('span', {}, x.code), el('em', {}, x.done ? 'Done' : x.start))))));

    const packRail = mine.length > 1 ? el('div', { class: 'fm-rail fm-packs' }, mine.map((p) => {
      const s = C.packStats(p, recs(p.id));
      return el('button', { type: 'button', class: pack && p.id === pack.id ? 'on' : '', 'aria-selected': pack && p.id === pack.id ? 'true' : 'false', on: () => swap({ name: 'war', course: f.code, pack: p.id }) }, el('b', {}, p.label || (p.kind === 'drill' ? 'Drill' : `Mock ${p.n}`)), el('span', {}, `${s.banked}/${s.total} · ${s.secured} secured`));
    })) : null;
    return [top('War room'), rail, hero, rankStrip(), packRail, el('div', { class: 'fm-cols' }, el('div', {}, colA), el('div', {}, colB))];
  }

  // Diagnosis packs: per-area first-try score bars and the verdict, with the threshold rule written out under it.
  function diagPanel(pack, r) {
    const D = C.diagnose(pack, r), dg = pack.diag;
    const STATE_D = { ok: 'Solid', patch: 'Patch', weak: 'Weak', open: 'Not yet' };
    const head = D.verdict
      ? el('div', { class: `fm-diag-v v-${D.verdict.level}` }, el('small', {}, `First-try score ${D.pct}%`), el('strong', {}, D.verdict.title), D.verdict.text ? el('p', {}, D.verdict.text) : null,
        D.verdict.level !== 'shift' && (D.weak.length || D.patch.length) ? el('p', {}, el('b', {}, 'Study: '), [...D.weak, ...D.patch].map((a) => a.area).join(', '), dg.where ? `. ${dg.where}` : '') : null)
      : el('div', { class: 'fm-diag-v v-open' }, el('small', {}, `${D.done} of ${D.n} answered${D.pct != null ? ` · ${D.pct}% so far` : ''}`), el('strong', {}, 'Verdict after the last question'), el('p', {}, 'Answer each one cold, with no hints. Only your first try counts.'));
    return panel('Diagnosis', `${D.done}/${D.n}`, head,
      el('ul', { class: 'fm-diag' }, D.areas.map((a) => el('li', { class: `d-${a.state}` }, el('button', { type: 'button', on: () => openQ(pack, pack.questions.find((q) => q.id === a.qs[0])) },
        el('span', {}, el('strong', {}, a.area), el('small', {}, a.done ? `${a.solid} solid · ${a.shaky} shaky · ${a.miss} missed${a.done < a.n ? ` · ${a.n - a.done} left` : ''}` : `${a.n} questions`)),
        el('i', {}, el('u', { style: `width:${a.pct || 0}%` }), el('s', { style: `left:${D.floor}%` }), el('s', { style: `left:${D.ready}%` })),
        el('b', {}, a.pct == null ? '–' : `${a.pct}%`), el('em', {}, STATE_D[a.state]))))),
      el('p', { class: 'fm-fine' }, dg.rule || `Solid = right on the first try with no hints, inside ${D.slowX}× par (1 point). Shaky = right but hinted or slow (½). Shift needs ${D.ready}% overall and no area under ${D.floor}%. Under ${D.study}% overall means keep studying.`));
  }

  // Course intel: marks against the class average and the instructor's review order (from the course's own coach site),
  // each review week linked to a practice pack on that topic when one is loaded.
  function intelPanel(intel, mine) {
    const P = C.intelPlan(intel), pct = (v) => (v == null ? '–' : `${Math.round(v * 10) / 10}%`);
    const packOf = (w) => mine.find((p) => (p.weeks || []).includes(w.w));
    const firstQ = (p, w) => p.questions.find((q) => q.week === w.w) || p.questions[0];
    const weekRow = (w, i) => {
      const p = packOf(w);
      return el('li', { class: w.weakLab ? 'weak' : '' }, el('button', { type: 'button', disabled: p ? null : true, on: p ? () => openQ(p, firstQ(p, w)) : null },
        el('b', {}, i != null ? String(i + 1) : `W${w.w}`), el('span', {}, el('strong', {}, `Week ${w.w} · ${w.topic}`),
          el('small', {}, `Lab ${pct(w.lab)} (class ${pct(w.labCls)}) · Assignment ${pct(w.asg)}`)),
        el('em', {}, w.weakLab ? 'Below class' : i === 0 ? 'First' : p ? 'Practise ›' : 'Keep fresh')));
    };
    return panel('Course intel', `${intel.asOf ? 'As of ' + new Date(intel.asOf + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''}`,
      el('div', { class: 'fm-intel-tiles' }, (intel.totals || []).map((t) => el('div', {}, el('small', {}, t.label), el('b', {}, pct(t.you)), el('span', {}, `class ${pct(t.cls)} · ${t.you >= t.cls ? '+' : ''}${Math.round((t.you - t.cls) * 10) / 10}`)))),
      P.review.length ? el('p', { class: 'fm-sub' }, intel.reviewNote || 'Review order for the final') : null,
      el('ol', { class: 'fm-intel' }, P.review.map((w, i) => weekRow(w, i))),
      P.rest.length ? el('p', { class: 'fm-sub' }, 'Rest of the term, weakest first') : null,
      el('ul', { class: 'fm-topics' }, P.rest.map((w) => el('li', {}, el('div', { class: 'fm-trow' }, el('span', {}, `W${w.w} ${w.topic}`), el('b', {}, `${pct(w.lab)} lab`),
        el('i', {}, el('u', { style: `width:${w.lab || 0}%` }), el('s', { style: `left:${w.labCls || 0}%` })))))),
      intel.mistakes && intel.mistakes.you && intel.mistakes.you.length ? el('p', { class: 'fm-sub' }, `Lab feedback: ${intel.mistakes.you.map((m) => `${m.type} ×${m.n} (${m.where})`).join(', ')}. Most common in the class: ${(intel.mistakes.classMix || []).slice(0, 2).map((x) => `${x[0].toLowerCase()} ${x[1]}%`).join(', ')}.`) : null,
      intel.habit ? el('p', { class: 'fm-intel-habit' }, el('b', {}, 'Habit · '), intel.habit) : null);
  }

  const railTab = (f) => (x) => el('button', { type: 'button', role: 'tab', 'aria-selected': x.code === f.code ? 'true' : 'false', class: `${x.code === f.code ? 'on' : ''}${x.done ? ' done' : ''}`, on: () => swap({ name: 'war', course: x.code }) }, el('b', {}, x.code), el('span', {}, x.done ? 'DONE' : `D-${C.daysLeft(x.date, Date.now())}`));
  const dayLabel = (key) => new Date(key + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });

  // ---------- mission complete: the report for a course whose exam is over ----------
  function mission(f, mine, list) {
    const end = C.examEnd(f);
    const mins = ((S().controls || {}).focusLog || []).filter((e) => e && e.t === 'Finals Mode' && e.s <= end).reduce((n, e) => n + (e.m || 0), 0);
    const R = C.missionReport({ items: mine.map((p) => ({ pack: p, recs: recs(p.id) })), runs: fm().runs || [], f, mins });
    const time = mins ? `${Math.floor(mins / 60)} h ${mins % 60} m` : R.paperSec ? C.fmtSec(R.paperSec) : '0 m';
    const next = list.find((x) => !x.done);
    const peak = Math.max(1, ...R.days.map((d) => d.n));
    const wall = [
      [`${R.secured}/${R.questions}`, 'Questions secured', R.worked < R.questions ? `${R.questions - R.worked} never opened` : 'Every one opened'],
      [`${R.banked}/${R.marks}`, 'Practice marks', `${R.marks ? Math.round((R.banked / R.marks) * 100) : 0}% banked`],
      [time, 'Study time logged', R.paperSec ? `${C.fmtSec(R.paperSec)} on paper` : ''],
      [R.runs.n ? `${R.runs.best}%` : '–', 'Best timed run', R.runs.n ? `${R.runs.n} run${R.runs.n === 1 ? '' : 's'} · avg ${R.runs.avg}%` : 'None filed'],
      [String(R.attempts), 'Attempts', `${R.hints} hint${R.hints === 1 ? '' : 's'} opened`],
      [`${R.papersDone}/${R.papers}`, 'Papers cleared', R.medals ? `${R.medals} medal${R.medals === 1 ? '' : 's'} earned` : ''],
    ];
    const notes = C.fieldNotes(R);
    const strip = R.days.length ? panel('The campaign', `${R.days.length} days · ${R.activeDays} worked`,
      el('div', { class: 'fm-camp', role: 'img', 'aria-label': `Results filed per day, ${dayLabel(R.days[0].key)} to exam day` }, R.days.map((d) => el('div', { class: d.exam ? 'x' : d.n ? 'on' : '', title: `${dayLabel(d.key)}: ${d.n}` }, el('i', { style: `height:${d.exam ? 100 : Math.max(d.n ? 8 : 2, (d.n / peak) * 100)}%` }), el('small', {}, d.exam ? 'EXAM' : '')))),
      el('p', { class: 'fm-sub' }, `${dayLabel(R.days[0].key)} to ${dayLabel(f.date)}. Bars show results filed on each day.`)) : null;
    return [
      el('section', { class: 'fm-done' },
        el('div', { class: 'fm-stamp', role: 'heading', 'aria-level': '1' }, el('span', {}, 'Mission'), el('span', {}, 'complete')),
        el('p', { class: 'fm-donesub' }, `${f.code} final · ${new Date(f.date + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })} · ${f.start}–${new Date(end).toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Edmonton' })} · ${f.place}`),
        el('div', { class: 'fm-donerank' }, el('div', { class: 'fm-badge', 'aria-hidden': 'true' }, el('b', {}, String(R.rank.i + 1))), el('div', {}, el('strong', {}, R.rank.name), el('small', {}, `${R.xp} XP earned on ${f.code}`)))),
      el('div', { class: 'fm-wall' }, wall.map(([v, l, s]) => el('div', {}, el('b', {}, v), el('span', {}, l), s ? el('small', {}, s) : null))),
      strip,
      el('div', { class: 'fm-cols' },
        el('div', {},
          panel('Ground held', 'By topic', el('ul', { class: 'fm-topics' }, R.topics.map((t) => el('li', {}, el('div', { class: 'fm-trow' }, el('span', {}, t.topic), el('b', {}, `${t.got}/${t.marks}`), el('i', {}, el('u', { style: `width:${t.marks ? (t.got / t.marks) * 100 : 0}%` }))))))),
          R.runs.n ? panel('Timed runs', `${R.runs.n} filed`, el('div', { class: 'fm-bars' }, R.runs.pcts.slice(-8).map((v) => el('div', {}, el('i', { style: `height:${v}%` }), el('b', {}, String(v)))))) : null),
        el('div', {},
          notes.length ? panel('Field notes', 'From your own records', el('ul', { class: 'fm-notes' }, notes.map((t) => el('li', {}, t)))) : null,
          panel('Papers on file', `${mine.length} kept`, mine.map((p) => { const s = C.packStats(p, recs(p.id)); return btn([el('span', {}, el('small', {}, `${p.code} · ${p.minutes} min`), el('strong', {}, p.title)), el('em', {}, `${s.secured}/${s.total}`)], () => go({ name: 'brief', pack: p.id }), 'fm-row'); })),
          next ? btn([el('span', {}, el('small', {}, 'Next target'), el('strong', {}, `${next.code} · ${dayLabel(next.date)} at ${next.start}`), el('small', {}, `${C.daysLeft(next.date, Date.now())} days out`)), el('em', {}, '›››')], () => swap({ name: 'war', course: next.code }), 'fm-order') : null)),
    ];
  }

  // ---------- briefing ----------
  function brief() {
    const p = packById(view.pack); if (!p) return [top('Briefing', true), el('p', { class: 'fm-empty' }, 'Loading…')];
    const r = recs(p.id), st = C.packStats(p, r), f = finals().find((x) => x.code === p.course);
    const left = f ? C.daysLeft(f.date, Date.now()) : 0, sister = p.kind !== 'drill' && packFor(p.course).some((x) => x.kind !== 'drill' && x.id !== p.id && C.packStats(x, recs(x.id)).allSecured), open = C.timedOpen(st, left) || sister, nx = C.nextQuestion(p, r), run = fm().run;
    const fixes = p.questions.filter((q) => q.keyfix);
    let early = false;
    const lens = [...new Set([p.minutes, 150, 180])].sort((a, b) => a - b), mins = runLen[p.id] || p.minutes;
    const timedBtn = btn(open ? `Start timed run · ${mins} min` : `Timed run locked · ${st.done}/${st.count} secured`, () => {
      if (!open && !early) { early = true; timedBtn.textContent = 'Tap again to open it early'; return; }
      startRun(p, mins);
    }, `fm-btn ${open ? '' : 'ghost'}`);
    const lenPick = el('div', { class: 'fm-len', role: 'group', 'aria-label': 'Run length' }, el('small', {}, 'Length'), ...lens.map((m) => el('button', { type: 'button', 'aria-pressed': m === mins ? 'true' : 'false', on: () => { runLen[p.id] = m; repaint(); } }, `${m} min`)), el('em', {}, mins === 180 ? 'Exam-day length. Same paper, so you get slack.' : mins === p.minutes ? 'The length this paper was written for.' : ''));
    return [top(p.code, true),
      el('section', { class: 'fm-title' }, el('p', { class: 'fm-k' }, `Briefing · ${p.course}`), el('h1', {}, p.title), el('p', { class: 'fm-sub' }, p.source)),
      el('div', { class: 'fm-cols' },
        el('div', {},
          panel('Specifics', 'Read once', el('ul', { class: 'fm-list' }, p.specifics.map((s) => el('li', {}, s)))),
          panel('Protocol', 'Two phases', el('ol', { class: 'fm-list' }, el('li', {}, 'Learn: review, solve on paper, mark, study the full-mark solution.'), el('li', {}, 'Secure: redo each lost question without hints.'), el('li', {}, 'Timed: pick 2 or 3 hours, any question order, no help, then mark it hard.'))),
          fixes.length ? panel('Answer key warning', `${fixes.length} fixes`, el('p', {}, `The posted solutions have problems in ${fixes.map((q) => 'Q' + q.n).join(', ')}. This app uses re-checked answers and explains each one.`)) : null),
        el('div', {},
          panel(`The ${p.total}`, `${st.secured} secured`, markMap(p, r)),
          run && run.p === p.id ? btn('Return to timed run', () => go({ name: 'run', pack: p.id })) : null,
          nx ? btn(`Engage Q${nx.n} · ${nx.topic}`, () => openQ(p, nx)) : null,
          run ? null : sheetOf(p),
          run ? null : lenPick,
          run ? null : timedBtn,
          el('ul', { class: 'fm-qs' }, p.questions.map((q) => el('li', {}, btn([el('b', {}, q.n), el('span', {}, q.topic, q.seen && q.seen.length ? el('i', { class: 'fm-seenN', title: `Seen in ${seenN(q)} exams` }, `×${seenN(q)}`) : null), el('em', { class: `s-${C.qState(q, r[q.id])}` }, r[q.id] ? `${r[q.id].s}/${q.marks}` : `${q.marks} pts`)], () => openQ(p, q), 'fm-qrow')))))),
    ];
  }

  // ---------- one question ----------
  function openQ(p, q) { work = { id: p.id + q.id, phase: 'review', hints: 0, ticks: q.scheme.map(() => false), why: null, advice: '', photos: [], since: Date.now(), via: 'self', busy: false, note: '', pick: null, locked: false }; go({ name: 'q', pack: p.id, q: q.id }); }
  function plot(kind) {
    if (kind === 'q3d21') return plot2021();
    if (kind === 'q9e15') return plot2015();
    if (kind === 'q7d17') return plot2017();
    const NS = 'http://www.w3.org/2000/svg', W = 320, H = 300, X = (x) => W / 2 + x * 14, Y = (y) => H / 2 - y * 7;
    const mk = (t, a) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fm-plot', role: 'img', 'aria-label': 'Graph of x cubed over x squared minus nine' });
    svg.append(mk('path', { d: `M0 ${H / 2}H${W}M${W / 2} 0V${H}`, class: 'axis' }), mk('path', { d: `M${X(-3)} 0V${H}M${X(3)} 0V${H}M${X(-11)} ${Y(-11)}L${X(11)} ${Y(11)}`, class: 'asym' }));
    for (const [a, b] of [[-11.4, -3.06], [-2.94, 2.94], [3.06, 11.4]]) {
      let d = '', pen = false;
      for (let i = 0; i <= 300; i++) { const x = a + ((b - a) * i) / 300, y = x ** 3 / (x * x - 9); if (Math.abs(y) > 22) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`; pen = true; }
      svg.append(mk('path', { d, class: 'curve' }));
    }
    const k = 3 * Math.sqrt(3), v = (9 * Math.sqrt(3)) / 2;
    for (const [x, y] of [[0, 0], [-k, -v], [k, v]]) svg.append(mk('circle', { cx: X(x), cy: Y(y), r: 3.5, class: 'pt' }));
    return svg;
  }
  function plot2015() {
    const NS = 'http://www.w3.org/2000/svg', W = 320, H = 300, X = (x) => 40 + x * 14, Y = (y) => 190 - y * 14;
    const mk = (t, a) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fm-plot', role: 'img', 'aria-label': 'Graph of 36 times 5 minus x over x minus 6 squared' });
    svg.append(mk('path', { d: `M0 ${Y(0)}H${W}M${X(0)} 0V${H}`, class: 'axis' }), mk('path', { d: `M${X(6)} 0V${H}`, class: 'asym' }));
    for (const [a, b] of [[-2.7, 5.93], [6.07, 19.5]]) {
      let d = '', pen = false;
      for (let i = 0; i <= 400; i++) { const x = a + ((b - a) * i) / 400, y = (36 * (5 - x)) / ((x - 6) ** 2); if (Y(y) > H - 4 || Y(y) < 4) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`; pen = true; }
      svg.append(mk('path', { d, class: 'curve' }));
    }
    for (const [x, y] of [[0, 5], [5, 0], [4, 9], [3, 8]]) svg.append(mk('circle', { cx: X(x), cy: Y(y), r: 3.5, class: 'pt' }));
    return svg;
  }
  function plot2017() {
    const NS = 'http://www.w3.org/2000/svg', W = 320, H = 300, X = (x) => 70 + x * 26, Y = (y) => 250 - y * 44;
    const mk = (t, a) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fm-plot', role: 'img', 'aria-label': 'Graph of x plus 1 squared over x minus 1 squared' });
    svg.append(mk('path', { d: `M0 ${Y(0)}H${W}M${X(0)} 0V${H}`, class: 'axis' }), mk('path', { d: `M${X(1)} 0V${H}M0 ${Y(1)}H${W}`, class: 'asym' }));
    for (const [a, b] of [[-2.6, 0.93], [1.07, 8.9]]) {
      let d = '', pen = false;
      for (let i = 0; i <= 400; i++) { const x = a + ((b - a) * i) / 400, y = ((x + 1) ** 2) / ((x - 1) ** 2); if (Y(y) < 4) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`; pen = true; }
      svg.append(mk('path', { d, class: 'curve' }));
    }
    for (const [x, y] of [[-1, 0], [-2, 1 / 9], [0, 1]]) svg.append(mk('circle', { cx: X(x), cy: Y(y), r: 3.5, class: 'pt' }));
    return svg;
  }
  function plot2021() {
    const NS = 'http://www.w3.org/2000/svg', W = 320, H = 300, X = (x) => W / 2 + x * 38, Y = (y) => H / 2 - y * 36;
    const mk = (t, a) => { const n = document.createElementNS(NS, t); for (const k in a) n.setAttribute(k, a[k]); return n; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fm-plot', role: 'img', 'aria-label': 'Graph of x cubed over x cubed plus two' });
    const va = -Math.cbrt(2);
    svg.append(mk('path', { d: `M0 ${H / 2}H${W}M${W / 2} 0V${H}`, class: 'axis' }), mk('path', { d: `M${X(va)} 0V${H}M0 ${Y(1)}H${W}`, class: 'asym' }));
    for (const [a, b] of [[-4.1, va - 0.01], [va + 0.01, 4.1]]) {
      let d = '', pen = false;
      for (let i = 0; i <= 400; i++) { const x = a + ((b - a) * i) / 400, y = x ** 3 / (x ** 3 + 2); if (Math.abs(y) > 3.6) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`; pen = true; }
      svg.append(mk('path', { d, class: 'curve' }));
    }
    for (const [x, y] of [[0, 0], [1, 1 / 3]]) svg.append(mk('circle', { cx: X(x), cy: Y(y), r: 3.5, class: 'pt' }));
    return svg;
  }
  // After each verdict: XP gained, rank progress, medals, pace and the running chain.
  function countUp(node, to) {
    if (reduced || to <= 0) { node.textContent = `+${to}`; return; }
    const t0 = performance.now();
    const step = (now) => { const k = Math.min(1, (now - t0) / 900); node.textContent = `+${Math.round(to * (1 - (1 - k) ** 3))}`; if (k < 1 && !dead) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function debrief(d) {
    const xp = el('b', { class: 'fm-xp' }, '+0'); countUp(xp, d.gain);
    const paceCls = d.sec <= d.par ? 'good' : d.sec > d.par * 1.5 ? 'slow' : '';
    return el('section', { class: `fm-deb${d.up ? ' up' : ''}` },
      d.up ? el('p', { class: 'fm-promo' }, el('i', {}), `Level up · ${d.rank.name}`) : null,
      el('div', { class: 'fm-debtop' }, xp, el('span', {}, 'XP')),
      el('div', { class: 'fm-rankbar' }, el('div', {}, el('b', {}, d.rank.name), el('em', {}, d.rank.next ? `${d.rank.toNext} XP to ${d.rank.next}` : 'Top level')), el('i', {}, el('u', { style: `width:${d.rank.pct}%` }))),
      el('div', { class: 'fm-stats' },
        el('span', { class: paceCls }, el('small', {}, 'Time'), C.fmtSec(d.sec), el('em', {}, `par ${C.fmtSec(d.par)}`)),
        el('span', {}, el('small', {}, 'Attempt'), `#${d.tries}`),
        el('span', { class: d.chain >= 2 ? 'hot' : '' }, el('small', {}, 'Chain'), `×${d.chain}`)),
      d.medals.length ? el('div', { class: 'fm-medals' }, d.medals.map((m) => el('span', { title: m.why }, el('i', {}), m.name))) : null);
  }
  function question() {
    const p = packById(view.pack), q = p && p.questions.find((x) => x.id === view.q);
    if (!q) return [top('Question', true), el('p', { class: 'fm-empty' }, 'Loading…')];
    if (!work || work.id !== p.id + q.id) work = { id: p.id + q.id, phase: 'review', hints: 0, ticks: q.scheme.map(() => false), why: null, advice: '', photos: [], since: Date.now(), via: 'self', busy: false, note: '', pick: null, locked: false };
    const w = work, i = p.questions.indexOf(q), next = C.nextQuestion(p, recs(p.id), q.id) || p.questions[i + 1] || null;
    const phase = (n) => { w.phase = n; enter = true; paint(); root.scrollTop = 0; };
    const mc = C.isMC(q);
    const STEPS = mc ? [['review', 'Review'], ['solve', 'Answer'], ['full', 'Full marks']] : [['review', 'Review'], ['solve', 'Solve'], ['check', 'Check'], ['full', 'Full marks']];
    // Multiple choice: tap an option (change it freely), then lock it in. The lock grades it against q.key, plays the reveal
    // and files the verdict like a marked scheme (one line: ticked if right), so XP, chain, medals and the mistake log all count it.
    let lockB = null;
    const lockLabel = () => (w.pick == null ? 'Pick an option' : `Lock answer · (${C.mcLabel(q, w.pick)})`);
    const so = !mc ? null : w.phase === 'solve' ? { mode: 'pick', pick: w.pick, onPick: (k, box) => {
      if (w.locked) return;
      w.pick = k; markPick(box, k);
      try { navigator.vibrate && navigator.vibrate(8); } catch { /* no haptics */ }
      if (lockB) { lockB.disabled = false; lockB.textContent = lockLabel(); lockB.classList.remove('wait'); }
    } } : w.phase === 'full' ? { mode: 'reveal', pick: w.pick } : { mode: 'pick', pick: null, onPick: (k) => { w.pick = k; phase('solve'); } };   // a tap while reviewing arms that option
    // Files the verdict for the current ticks: the record, the debrief numbers and the haptic. Saving is up to the caller.
    const verdict = (extra) => {
      const score = C.scoreOf(q, w.ticks);
      const prev = recs(p.id)[q.id] || {}, now = Date.now();
      const sec = Math.min(5400, Math.max(1, Math.round((now - w.since) / 1000)));
      const lost = q.scheme.map((_, k) => k).filter((k) => !w.ticks[k]);
      const lc = { ...(prev.lc || {}) }; for (const k of lost) lc[k] = (lc[k] || 0) + 1;
      const first = C.keepFirst(prev, { s: score, h: w.hints, sec });
      const rec = { s: score, h: w.hints, at: now, via: w.via, sec, tot: (prev.tot || 0) + sec, tries: (prev.tries || 0) + 1, lost, lc, ...first, ...(w.mine ? { a: w.mine } : {}), ...extra };
      const before = { xp: xpNow(), rank: C.rankOf(xpNow()).name, chain: chainNow() };
      w.final = rec; finished++;
      (over[p.id] ||= {})[q.id] = rec;               // visible at once, so the debrief already counts it
      const after = xpNow();
      w.deb = { gain: after - before.xp, xp: after, rank: C.rankOf(after), up: C.rankOf(after).name !== before.rank, chain: chainNow(), medals: C.medalsOf(q, rec, C.parSec(p, q)), sec, par: C.parSec(p, q), tries: rec.tries };
      try { navigator.vibrate && navigator.vibrate(st0(score, q) ? [30, 40, 30] : [60, 50, 60]); } catch { /* no haptics */ }
      return rec;
    };
    const lockIt = () => {
      if (w.pick == null || w.locked) return;
      w.locked = true; w.via = 'tap'; w.ticks = C.mcTicks(q, w.pick);
      const rec = verdict({ pk: C.mcLabel(q, w.pick) }), right = st0(rec.s, q);
      const box = page.querySelector('.fm-problem .fm-opts');
      if (box) revealIn(box, q, w.pick);
      if (lockB) { lockB.disabled = true; lockB.textContent = right ? `Correct · +${rec.s}` : `Wrong · answer (${q.key})`; lockB.classList.add(right ? 'won' : 'lost'); }
      put({ q: { [p.id]: { [q.id]: rec } } });
      setTimeout(() => { if (!dead && work === w && view.name === 'q') phase('full'); }, reduced ? 0 : 1500);
    };
    const at = STEPS.findIndex((s) => s[0] === w.phase);
    const out = [top(`Q${q.n} · ${i + 1} of ${p.questions.length}`, true),
      el('ol', { class: 'fm-steps' }, STEPS.map(([, label], k) => el('li', { class: k < at ? 'past' : k === at ? 'now' : '' }, label))),
      el('section', { class: 'fm-problem' }, el('header', {}, el('span', {}, q.topic), el('b', {}, `${q.marks} marks`)), body(q, p, so), prov(q))];
    if (w.phase === 'review') {
      out.push(panel('Review', 'Know this first', el('ul', { class: 'fm-list' }, q.review.map((t) => el('li', { class: 'fm-tex', tex: t })))),
        btn(mc ? 'I am ready. Show the options' : 'I am ready. Start solving', () => { w.since = Date.now(); phase('solve'); }),
        btn(mc ? 'I already have my answer. Pick it' : 'I already solved it. Mark it', () => phase(mc ? 'solve' : 'check'), 'fm-btn ghost'));
    }
    if (w.phase === 'solve') {
      out.push(el('div', { class: 'fm-watch' }, el('span', {}, mc ? 'Clock running · untimed' : 'On paper · untimed'), el('b', { 'data-since': w.since }, '0:00:00')),
        panel('Solving tips', `${w.hints}/${q.tips.length} opened`, el('ol', { class: 'fm-hints' }, q.tips.map((t, k) => k < w.hints ? el('li', { class: 'fm-tex', tex: t }) : null)),
          w.hints < q.tips.length ? btn(`Open hint ${w.hints + 1}`, () => { w.hints++; paint(); }, 'fm-btn ghost') : null),
        mc ? (lockB = btn(lockLabel(), lockIt, `fm-btn fm-lockin${w.pick == null ? ' wait' : ''}`, { disabled: w.pick == null })) : btn('Done. Check my solution', () => phase('check')));
    }
    if (w.phase === 'check' && w.mine == null) {
      // The final answer is typed before the marking scheme, which holds the solution, can be seen.
      const box = el('textarea', { class: 'fm-mine', rows: 2, maxlength: 300, 'aria-label': 'Your final answer', placeholder: 'Type your final answer' });
      const see = btn('Show the marking scheme', () => { w.mine = box.value.trim(); paint(); }, 'fm-btn', { disabled: true });
      box.addEventListener('input', () => { see.disabled = !box.value.trim(); });
      out.push(panel('Your answer', 'Before you look', box), see, btn('I don\'t have an answer', () => { w.mine = ''; paint(); }, 'fm-btn ghost'));
    } else if (w.phase === 'check') {
      if (w.mine) out.push(panel('Your answer', 'As you typed it', el('p', {}, w.mine)));
      const score = C.scoreOf(q, w.ticks);
      const runScan = async () => {
        if (w.busy || !w.photos.length) return;
        w.busy = true; w.note = 'Scanning your page… this takes a few seconds.'; repaint();
        try {
          const mod = await import('./scan.js');
          const res = await mod.scan(config, w.photos, q);
          Object.assign(w, { ticks: res.ticks, why: res.why, advice: res.advice, via: 'scan', note: res.unreadable ? 'Unreadable: ' + res.unreadable : 'Scanned. Check each line and correct anything it misread.' });
        } catch (e) {
          let mod = null; try { mod = await import('./scan.js'); } catch { /* offline */ }
          w.note = mod ? mod.friendly(e) : 'Could not load the scanner. Check the connection.';
        }
        w.busy = false; if (!dead && work === w) repaint();
      };
      const pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
      pick.addEventListener('change', async () => {
        const files = [...pick.files].slice(0, 3);
        if (!files.length) return;
        w.note = 'Photo received. Preparing it…'; w.busy = true; repaint();
        try {
          const { shrink } = await import('./scan.js');
          w.photos = await Promise.all(files.map(shrink));
        } catch { w.photos = []; w.busy = false; w.note = 'Could not open that photo. Try a screenshot or take it again.'; repaint(); return; }
        w.busy = false; repaint(); runScan();
      });
      const school = async () => {
        let copied = true;
        try { await navigator.clipboard.writeText(C.markPrompt(q)); } catch { copied = false; }
        toast(copied ? 'Prompt copied. Paste it in Gemini and attach your photo.' : 'Could not copy. Allow clipboard access and try again.');
        if (copied) window.open('https://gemini.google.com/app?authuser=' + encodeURIComponent(S().email || ''), '_blank', 'noopener');
      };
      out.push(panel('Scan', 'Optional', pick,
        w.photos.length ? el('div', { class: `fm-shots${w.busy ? ' busy' : ''}` }, w.photos.map((u) => el('img', { src: u, alt: 'Your solution' }))) : el('p', { class: 'fm-sub' }, 'Photograph your page, or just tick the lines yourself.'),
        el('div', { class: 'fm-two' }, btn(w.photos.length ? 'Change photo' : 'Add photo', () => pick.click(), 'fm-btn ghost'),
          w.photos.length ? btn(w.busy ? 'Scanning…' : 'Scan with Gemini', runScan, 'fm-btn', { disabled: w.busy }) : btn('Use school Gemini', school, 'fm-btn ghost')),
        w.photos.length ? btn('Use school Gemini instead', school, 'fm-link') : null,
        w.note ? el('p', { class: 'fm-note' }, w.note) : null,
        w.advice ? el('p', { class: 'fm-note' }, w.advice) : null,
        el('p', { class: 'fm-fine' }, 'In-app scans use the free Gemini tier: Google may use and review what you send. School Gemini does not.')),
      panel('Marking scheme', `${score}/${q.marks}`, el('p', { class: 'fm-sub' }, 'Tick only what is clearly written on your page.'),
        el('ul', { class: 'fm-scheme' }, q.scheme.map((l, k) => el('li', {}, el('button', { type: 'button', 'aria-pressed': w.ticks[k] ? 'true' : 'false', on: () => { w.ticks[k] = !w.ticks[k]; const y = root.scrollTop; paint(); root.scrollTop = y; } },
          el('i', {}), el('span', {}, el('span', { class: 'fm-tex', tex: l.t }), w.why && w.why[k] ? el('small', {}, w.why[k]) : null), el('b', {}, `+${l.m}`))))),
        el('p', { class: 'fm-sub' }, 'Scheme written for StudyHub, not by your instructor.')),
      btn(`Lock verdict · ${score}/${q.marks}`, async () => {
        const rec = verdict();
        phase('full');
        await put({ q: { [p.id]: { [q.id]: rec } } });
      }));
    }
    if (w.phase === 'full') {
      const rec = w.final, st = C.qState(q, rec), lost = q.scheme.filter((_, k) => !w.ticks[k]);
      out.splice(2, 0, el('section', { class: `fm-verdict s-${st}` }, el('b', {}, `${rec.s}/${q.marks}`), el('span', {}, STATE[st]),
        mc && w.pick != null ? el('small', {}, rec.s ? `(${C.mcLabel(q, w.pick)}) locked in` : `You picked (${C.mcLabel(q, w.pick)}) · answer is (${q.key})`) : null), w.deb ? debrief(w.deb) : null);
      if (lost.length && !mc) out.push(panel('Marks you left', `-${q.marks - rec.s}`, el('ul', { class: 'fm-list bad' }, lost.map((l) => el('li', { class: 'fm-tex', tex: l.t })))));
      if (q.keyfix) out.push(panel('Answer key warning', 'Verified', el('p', { class: 'fm-tex', tex: q.keyfix })));
      out.push(panel('Full-mark solution', `${q.marks}/${q.marks}`, el('ol', { class: 'fm-sol' }, q.solution.map((s) => el('li', { class: 'fm-tex', tex: s }))), q.plot ? plot(q.plot) : null, ...(figs(q, 'solFig') || []),
        el('p', { class: 'fm-answer' }, el('span', {}, 'Answer'), el('b', { class: 'fm-tex', tex: q.answer }))),
      panel('Trap', 'Remember', el('p', { class: 'fm-tex', tex: q.trap })),
      q.exam ? panel('Exam tip', 'On the day', el('p', { class: 'fm-tex', tex: q.exam })) : null,
      ...(st === 'secured'
        ? [next ? btn(`Next target · Q${next.n} ${next.topic}`, () => { work = null; swap({ ...view, q: next.id }); }) : btn('Every mark secured. War room', () => { work = null; swap({ name: 'war', course: p.course, pack: p.id }); }),
          btn('Redo this one', () => { work = null; paint(); root.scrollTop = 0; }, 'fm-link')]
        : [btn('Secure it now. Redo with no hints', () => { work = null; paint(); root.scrollTop = 0; }),
          next ? btn(`Next target · Q${next.n} ${next.topic}`, () => { work = null; swap({ ...view, q: next.id }); }, 'fm-btn ghost') : null]),
      btn('War room', () => { work = null; swap({ name: 'war', course: p.course, pack: p.id }); }, 'fm-link'));
    }
    return out;
  }

  // ---------- timed run ----------
  async function startRun(p, min) {
    const start = Date.now();
    go({ name: 'run', pack: p.id });
    await put({ run: { p: p.id, start, stop: 0, min: min || p.minutes } });
  }
  let marking = null, runPicks = null;
  const runLen = {};
  // Multiple-choice answers picked during a timed run: saved to the run as { questionId: option index } and shown only as
  // picked (no right or wrong) until pens down. Taps show at once; the database copy catches up behind them.
  const picksOf = (run) => {
    if (!runPicks || runPicks.start !== run.start) runPicks = { start: run.start, m: {} };
    return { ...(run.picks || {}), ...runPicks.m };
  };
  function runView() {
    const p = packById(view.pack), run = fm().run;
    if (!p) return [top('Timed run', true), el('p', { class: 'fm-empty' }, 'Loading…')];
    if (!run || run.p !== p.id) return [top(p.code, true), el('p', { class: 'fm-empty' }, 'No run in progress.')];
    if (!run.stop) {
      let sure = false;
      const down = btn('Pens down. Mark it', () => {
        if (!sure) { sure = true; down.textContent = 'Tap again to end the run'; return; }
        put({ run: { stop: Date.now() } });
      });
      let drop = false;
      const abort = btn('Abort run', () => { if (!drop) { drop = true; abort.textContent = 'Tap again to discard it'; return; } put({ run: null }); history.back(); }, 'fm-link');
      // Lap marks: tap when you start each question, so the report knows where the time went.
      const laps = Object.entries(run.laps || {}).sort((a, b) => Number(a[0]) - Number(b[0])).map(([, v]) => v).filter(Boolean);
      const curId = laps.length ? laps[laps.length - 1].q : null, curI = curId ? p.questions.findIndex((x) => x.id === curId) : -1;
      const lim = run.min || p.minutes;
      const lap = (id, scroll = true) => {
        if (id === curId) return;
        put({ run: { laps: { [laps.length]: { q: id, at: Date.now() } } } });
        if (scroll) setTimeout(() => { const t = page.querySelector(`[data-q="${id}"]`); if (t) t.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }); }, 60);
      };
      const picks = picksOf(run), mcQs = p.questions.filter(C.isMC);
      const answered = () => mcQs.filter((q) => Number.isInteger(picks[q.id])).length;
      // Picking an option also starts the clock on that question (after the tap animation, since a lap repaints the sheet).
      const pickRun = (q) => (k, box) => {
        picks[q.id] = runPicks.m[q.id] = k; markPick(box, k);
        try { navigator.vibrate && navigator.vibrate(8); } catch { /* no haptics */ }
        put({ run: { picks: { [q.id]: k } } });
        const a = page.querySelector('.fm-ans'); if (a) a.textContent = `${answered()}/${mcQs.length} answered`;
        const j = page.querySelector(`[data-pq="${q.id}"]`); if (j) j.classList.add('ans');
        if (q.id !== curId) setTimeout(() => { if (!dead && view.name === 'run') lap(q.id, false); }, reduced ? 0 : 450);
      };
      // Any order: tap a question to start (or resume) it. Time on a question adds up across visits.
      const spent = C.lapSecs(run.laps, Date.now()), touched = p.questions.filter((q) => spent[q.id]).length;
      const fresh = p.questions.filter((q) => !spent[q.id]), nxtQ = fresh.find((q) => p.questions.indexOf(q) > curI) || fresh[0];
      const cur = curI >= 0 ? p.questions[curI] : null;
      const lapBar = el('div', { class: 'fm-lapbar' },
        el('div', { class: 'fm-lapnow' },
          el('div', {}, el('span', {}, cur ? el('small', {}, 'On') : el('small', {}, 'Pick any question'), cur ? `Q${cur.n}` : '—', laps.length ? el('em', { 'data-since': laps[laps.length - 1].at }, '0:00:00') : null),
            el('small', { class: 'fm-par' }, cur ? `${cur.marks} marks · par ${Math.max(1, Math.round(C.parSec(p, cur) / 60))} min · ${touched}/${p.questions.length} touched` : `${touched}/${p.questions.length} touched`),
            mcQs.length ? el('small', { class: 'fm-par fm-ans' }, `${answered()}/${mcQs.length} answered`) : null),
          nxtQ ? btn(`Next fresh · Q${nxtQ.n}`, () => lap(nxtQ.id), 'fm-btn ghost') : null),
        el('div', { class: 'fm-pick', role: 'group', 'aria-label': 'Jump to any question' }, p.questions.map((q) => {
          const s0 = spent[q.id] || 0, on = q.id === curId;
          return el('button', { type: 'button', class: `${on ? 'on' : ''}${s0 && !on ? ' seen' : ''}${Number.isInteger(picks[q.id]) ? ' ans' : ''}`, 'data-pq': q.id, 'aria-current': on ? 'true' : null, title: `${q.topic} · ${q.marks} marks`, on: () => lap(q.id) }, el('b', {}, q.n), el('small', {}, s0 ? `${Math.max(1, Math.round(s0 / 60))}m` : `${q.marks}`));
        })));
      return [top(p.code, true),
        el('section', { class: 'fm-clock' }, el('span', {}, `Time remaining · ${lim} min run`), el('b', { 'data-deadline': run.start + lim * 60e3 }, '0:00:00'), el('small', {}, mcQs.length === p.questions.length ? 'No hints, no calculator. Tap your answers in any order. Results show after pens down.' : mcQs.length ? 'No hints, no calculator. Work in any order. Tap the choice answers; results show after pens down.' : 'Paper and pen only. No hints, no calculator. Work in any order.')),
        lapBar, sheetOf(p),
        el('div', { class: 'fm-sheet' }, p.questions.map((q) => el('section', { class: `fm-problem${q.id === curId ? ' now' : ''}`, 'data-q': q.id }, el('header', { on: () => lap(q.id) }, el('span', {}, `Question ${q.n}`, spent[q.id] && q.id !== curId ? el('i', {}, ` · ${Math.max(1, Math.round(spent[q.id] / 60))} min so far`) : null), el('b', {}, `${q.marks} marks`)), body(q, p, { mode: 'pick', pick: picks[q.id], onPick: pickRun(q) })))),
        down, abort];
    }
    if (!marking || marking.start !== run.start) marking = { start: run.start, ticks: {} };
    // Choice questions grade themselves from the picks; the rest are ticked by hand as before.
    const picks = picksOf(run), mcQs = p.questions.filter(C.isMC);
    const ticksOf = (q) => (C.isMC(q) ? C.mcTicks(q, picks[q.id]) : (marking.ticks[q.id] ||= q.scheme.map(() => false)));
    const total = p.questions.reduce((n, q) => n + C.scoreOf(q, ticksOf(q)), 0);
    const mcRight = mcQs.filter((q) => C.mcTicks(q, picks[q.id])[0]).length;
    const used = Math.round((run.stop - run.start) / 60e3);
    const file = btn(`File report · ${total}/${p.total}`, () => {
      file.disabled = true;
      const at = Date.now(), q = {};
      const secs = C.lapSecs(run.laps, run.stop), base = recs(p.id);
      for (const x of p.questions) {
        const t = ticksOf(x), prev = base[x.id] || {}, sec = secs[x.id] || 0, pk = C.isMC(x) && Number.isInteger(picks[x.id]) ? { pk: C.mcLabel(x, picks[x.id]) } : {};
        const lost = x.scheme.map((_, k) => k).filter((k) => !t[k]), lc = { ...(prev.lc || {}) };
        for (const k of lost) lc[k] = (lc[k] || 0) + 1;
        const first = C.keepFirst(prev, { s: C.scoreOf(x, t), h: 0, sec });
        q[x.id] = { s: C.scoreOf(x, t), h: 0, at, via: 'timed', tries: (prev.tries || 0) + 1, lost, lc, ...first, ...pk, ...(sec ? { sec, tot: (prev.tot || 0) + sec } : {}) };
        (over[p.id] ||= {})[x.id] = q[x.id];
      }
      finished++;
      put({ q: { [p.id]: q }, run: null }, { run: { p: p.id, at, score: total, used }, course: p.course });   // saves offline too
      toast(`Report filed: ${total}/${p.total} in ${used} min.`); marking = null; runPicks = null;
      swap({ name: 'war', course: p.course });
    });
    return [top('Mark the run', true),
      el('section', { class: 'fm-clock' }, el('span', {}, `${used} of ${run.min || p.minutes} minutes used`), el('b', {}, `${total}/${p.total}`), el('small', {}, [used > (run.min || p.minutes) ? `${used - (run.min || p.minutes)} minutes over time.` : '', mcQs.length ? `${mcRight}/${mcQs.length} choices correct, marked from your taps.` : '', mcQs.length < p.questions.length ? 'Tick only what is on your page.' : ''].filter(Boolean).join(' '))),
      mcQs.length ? el('div', { class: 'fm-tally', role: 'img', 'aria-label': `${mcRight} of ${mcQs.length} multiple-choice answers correct` }, mcQs.map((q, k) => {
        const pk = picks[q.id], ok = C.mcTicks(q, pk)[0];
        return el('i', { class: ok ? 'r-ok' : Number.isInteger(pk) ? 'r-bad' : 'r-skip', title: `Q${q.n}: ${ok ? 'correct' : Number.isInteger(pk) ? 'wrong' : 'no answer'}`, style: `--k:${Math.min(k, 60)}` });
      })) : null,
      ...p.questions.map((q) => {
        const t = ticksOf(q), mcq = C.isMC(q), pk = picks[q.id];
        const res = mcq ? (t[0] ? ' r-ok' : Number.isInteger(pk) ? ' r-bad' : ' r-skip') : '';
        return el('details', { class: `fm-mark${res}`, open: marking.openId === q.id }, el('summary', { on: (e) => { e.preventDefault(); marking.openId = marking.openId === q.id ? null : q.id; const y = root.scrollTop; paint(); root.scrollTop = y; } }, el('span', {}, `Q${q.n} · ${q.topic}`), el('b', {}, mcq ? `${Number.isInteger(pk) ? '(' + C.mcLabel(q, pk) + ')' : 'blank'} · ${C.scoreOf(q, t)}/${q.marks}` : `${C.scoreOf(q, t)}/${q.marks}`)),
          mcq ? el('div', {}, body(q, p, { mode: 'reveal', pick: pk }), Number.isInteger(pk) ? null : el('p', { class: 'fm-note' }, 'No answer tapped. On the real exam, never leave a bubble blank.'),
            el('p', { class: 'fm-answer' }, el('span', {}, 'Answer'), el('b', { class: 'fm-tex', tex: q.answer })))
          : el('div', {}, body(q, p), el('ul', { class: 'fm-scheme' }, q.scheme.map((l, k) => el('li', {}, el('button', { type: 'button', 'aria-pressed': t[k] ? 'true' : 'false', on: () => { t[k] = !t[k]; const y = root.scrollTop; paint(); root.scrollTop = y; } }, el('i', {}), el('span', { class: 'fm-tex', tex: l.t }), el('b', {}, `+${l.m}`))))),
            ...(figs(q, 'solFig') || []), el('p', { class: 'fm-answer' }, el('span', {}, 'Answer'), el('b', { class: 'fm-tex', tex: q.answer }))));
      }), file];
  }

  const VIEWS = { war, brief, q: question, run: runView };
  const repaint = () => { const y = root.scrollTop; paint(); root.scrollTop = y; };
  function paint() {
    if (dead) return;
    page.dataset.view = view.name;
    page.replaceChildren(...VIEWS[view.name]().flat().filter(Boolean));
    page.classList.toggle('enter', enter && !reduced);
    if (enter) [...page.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 9)));
    enter = false;
    tick();
  }
  // Called whenever app data changes. A question in progress is left alone so ticks and photos never jump.
  // Supply drops earned here (an hour of work today, a mock secured, a timed run, an exam) are opened on Today.
  let dropsSeen = -1;
  function dropCheck() {
    if (!S().gotControls) return;
    let n = 0; try { n = earnings(S()).length; } catch { return; }
    if (dropsSeen >= 0 && n > dropsSeen) toast(n - dropsSeen > 1 ? `${n - dropsSeen} supply drops earned. Open them on Today.` : 'Supply drop earned. Open it on Today.');
    dropsSeen = n;
  }
  function update() {
    catchUp(); dropCheck();
    const f0 = fm(), quiet = f0.run && !f0.run.stop ? { ...f0, run: { ...f0.run, picks: null } } : f0;    // picks are drawn in place when tapped
    const sig = JSON.stringify([S().data.finals && S().data.finals.updatedAt, finals().map((f) => f.code + f.date), quiet, !!S().data.week]);
    if (sig === seen) return;
    seen = sig;
    if (view.name === 'q' && page.querySelector('.fm-problem')) return;
    const y = root.scrollTop; paint(); root.scrollTop = y;
  }

  texReady().then(() => { paint(); });
  if (!reduced) {
    const boot = el('div', { class: 'fm-boot', 'aria-hidden': 'true' }, el('div', {}, el('i', {}), el('p', {}, 'Secure channel'), el('h2', {}, 'Finals mode'), el('p', {}, 'Loading orders'), el('u', {})));
    root.append(boot); setTimeout(() => boot.remove(), 1500);
  }
  void root.offsetWidth; root.classList.add('on');
  timer = setInterval(tick, 1000);
  update(); paint();
  return { update, close: () => leave(true) };
}
