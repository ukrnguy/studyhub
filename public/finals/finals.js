// Finals Mode: the whole app switches into an operations console for the finals.
// Screens: war room, briefing, question (review, solve, check, full marks), timed run, debrief.
import { setTex, texReady } from '../ascent/tex.js';
import * as C from './core.js';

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
const panel = (title, code, ...body) => el('section', { class: 'fm-panel' }, el('header', {}, el('h3', {}, title), code ? el('span', {}, code) : null), el('div', { class: 'fm-in' }, ...body));
const STATE = { open: 'Untouched', lost: 'Marks lost', assisted: 'Full, with hints', secured: 'Secured' };

export function openFinals({ getState, save, onExit, config, reduced, logTime }) {
  const root = el('div', { id: 'fm', role: 'dialog', 'aria-label': 'Finals Mode' });
  const page = el('div', { class: 'fm-page' });
  const toastEl = el('p', { class: 'fm-toast', role: 'status', hidden: true });
  root.append(el('div', { class: 'fm-grid', 'aria-hidden': 'true' }), page, toastEl);
  document.body.appendChild(root);

  let view = { name: 'war', course: null }, n = 1, work = null, timer = 0, toastT = 0, dead = false, seen = '';
  const S = () => getState();
  const packs = () => ((S().data.finals || {}).packs) || [];
  const fm = () => (S().controls || {}).fm || {};
  const recs = (id) => (fm().q || {})[id] || {};
  const finals = () => (((S().data.week || {}).finals) || []).filter((f) => C.daysLeft(f.date, Date.now()) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const packFor = (course) => packs().filter((p) => p.course === course);
  const packById = (id) => packs().find((p) => p.id === id);

  // Study time: every minute spent in Finals Mode (screen visible) is logged like a focus block, so it counts in the study stats.
  let acc = 0, lastBeat = Date.now(), began = Date.now(), finished = 0;
  function beat() { const now = Date.now(); if (!document.hidden && !dead) acc += Math.min(now - lastBeat, 3000); lastBeat = now; if (acc >= 10 * 60e3) flushTime(); }
  function flushTime() {
    const m = Math.floor(acc / 60e3);
    if (m < 1 || !logTime) return;
    acc -= m * 60e3;
    const f = finished ? 1 : 0; finished = 0;
    logTime({ s: began, m, p: 0, c: view.course || '', t: 'Finals Mode', f });
    began = Date.now();
  }
  const onHide = () => { beat(); if (document.hidden) flushTime(); };
  document.addEventListener('visibilitychange', onHide); window.addEventListener('pagehide', onHide);

  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 4200); }
  async function put(patch, extra) { try { await save(patch, extra); return true; } catch (e) { toast('Could not save: ' + (e.code || 'error')); return false; } }

  function go(next, push = true) {
    view = { course: view.course, ...next };
    if (push) history.pushState({ fm: view, n: ++n }, '');
    paint(); root.scrollTop = 0;
  }
  const swap = (next) => { view = next; history.replaceState({ fm: view, n }, ''); paint(); root.scrollTop = 0; };
  const onPop = (e) => { if (e.state && e.state.fm) { view = e.state.fm; n = e.state.n; paint(); } else leave(false); };
  window.addEventListener('popstate', onPop);
  const onKey = (e) => { if (e.key === 'Escape') { if (view.name === 'war') leave(true); else history.back(); } };
  window.addEventListener('keydown', onKey);
  history.pushState({ fm: view, n }, '');

  function leave(rewind) {
    if (dead) return;
    beat(); flushTime(); dead = true; clearInterval(timer);
    document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onHide);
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
    const left = C.daysLeft(f.date, Date.now()), mine = packFor(f.code), pack = mine[0];
    const r = pack ? recs(pack.id) : {}, st = pack ? C.packStats(pack, r) : null;
    const run = fm().run;

    const rail = el('div', { class: 'fm-rail', role: 'tablist' }, list.map((x) => el('button', { type: 'button', role: 'tab', 'aria-selected': x.code === f.code ? 'true' : 'false', class: x.code === f.code ? 'on' : '', on: () => swap({ name: 'war', course: x.code }) }, el('b', {}, x.code), el('span', {}, `D-${C.daysLeft(x.date, Date.now())}`))));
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
      colA.push(nx
        ? btn([el('span', {}, el('small', {}, st.attempted ? 'Next move' : 'First move'), el('strong', {}, `Q${nx.n} · ${nx.topic}`), el('small', {}, `${nx.marks} marks · ${STATE[C.qState(nx, r[nx.id])]}`)), el('em', {}, '›››')], () => openQ(pack, nx), 'fm-order')
        : btn([el('span', {}, el('small', {}, 'Every mark secured'), el('strong', {}, 'Run it against the clock')), el('em', {}, '›››')], () => go({ name: 'brief', pack: pack.id }), 'fm-order'));
      colA.push(panel('The 100', `${st.banked} banked · ${st.secured} secured`, markMap(pack, r),
        el('div', { class: 'fm-legend' }, Object.entries(STATE).map(([k, v]) => el('span', { class: `s-${k}` }, el('i', {}), v)))));
      colA.push(panel('Operations', `${mine.length} loaded`, mine.map((p) => {
        const s = C.packStats(p, recs(p.id));
        return btn([el('span', {}, el('small', {}, `${p.code} · ${p.minutes} min`), el('strong', {}, p.title)), el('em', {}, `${s.secured}/${s.total}`)], () => go({ name: 'brief', pack: p.id }), 'fm-row');
      })));
      colB.push(panel('Where the marks are', 'Most to gain first', el('ul', { class: 'fm-topics' }, C.topicStats(pack, r).map((t) => el('li', {}, el('button', { type: 'button', on: () => openQ(pack, pack.questions.find((q) => q.id === (t.open || t.first))) },
        el('span', {}, t.topic), el('b', {}, `${t.got}/${t.marks}`), el('i', {}, el('u', { style: `width:${(t.got / t.marks) * 100}%` }))))))));
      const runs = (fm().runs || []).filter((x) => mine.some((p) => p.id === x.p));
      if (runs.length) colB.push(panel('Timed results', `${runs.length} run${runs.length === 1 ? '' : 's'}`, el('div', { class: 'fm-bars' }, runs.slice(-8).map((x) => el('div', {}, el('i', { style: `height:${x.score}%` }), el('b', {}, String(x.score)))))));
    } else {
      colA.push(panel('No mock loaded', f.code, el('p', {}, S().data.finals === undefined ? 'Loading mocks…' : `No practice exam is loaded for ${f.code} yet. MATH 100 comes first.`)));
    }
    const topics = (f.map || []).filter((m) => m.state !== 'ready').slice(0, 5);
    if (!pack && topics.length) colA.push(panel('Weak points', `${(f.map || []).filter((m) => m.state !== 'ready').length} open`, el('ul', { class: 'fm-list' }, topics.map((m) => el('li', {}, m.t)))));
    colB.push(panel('Campaign', `To ${f.code}`, el('ol', { class: 'fm-plan' }, C.campaign(f.date, Date.now()).map((d) => el('li', { class: `${d.today ? 'now' : ''}${d.left === 0 ? ' zero' : ''}` }, el('b', {}, d.label), el('span', {}, pack ? d.order : d.left === 0 ? 'Exam day' : 'Review topics'))))));
    colB.push(panel('Exam sequence', `${list.length} targets`, el('ul', { class: 'fm-seq' }, list.map((x) => el('li', { class: x.code === f.code ? 'on' : '' }, el('b', {}, new Date(x.date + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })), el('span', {}, x.code), el('em', {}, x.start))))));

    return [top('War room'), rail, hero, el('div', { class: 'fm-cols' }, el('div', {}, colA), el('div', {}, colB))];
  }

  // ---------- briefing ----------
  function brief() {
    const p = packById(view.pack); if (!p) return [top('Briefing', true), el('p', { class: 'fm-empty' }, 'Loading…')];
    const r = recs(p.id), st = C.packStats(p, r), f = finals().find((x) => x.code === p.course);
    const left = f ? C.daysLeft(f.date, Date.now()) : 0, open = C.timedOpen(st, left), nx = C.nextQuestion(p, r), run = fm().run;
    const fixes = p.questions.filter((q) => q.keyfix);
    let early = false;
    const timedBtn = btn(open ? 'Start timed run' : `Timed run locked · ${st.done}/${st.count} secured`, () => {
      if (!open && !early) { early = true; timedBtn.textContent = 'Tap again to open it early'; return; }
      startRun(p);
    }, `fm-btn ${open ? '' : 'ghost'}`);
    return [top(p.code, true),
      el('section', { class: 'fm-title' }, el('p', { class: 'fm-k' }, `Briefing · ${p.course}`), el('h1', {}, p.title), el('p', { class: 'fm-sub' }, p.source)),
      el('div', { class: 'fm-cols' },
        el('div', {},
          panel('Specifics', 'Read once', el('ul', { class: 'fm-list' }, p.specifics.map((s) => el('li', {}, s)))),
          panel('Protocol', 'Two phases', el('ol', { class: 'fm-list' }, el('li', {}, 'Learn: review, solve on paper, mark, study the full-mark solution.'), el('li', {}, 'Secure: redo each lost question without hints.'), el('li', {}, 'Timed: two hours, no help, then mark it hard.'))),
          fixes.length ? panel('Answer key warning', `${fixes.length} fixes`, el('p', {}, `The posted solutions have problems in ${fixes.map((q) => 'Q' + q.n).join(', ')}. This app uses re-checked answers and explains each one.`)) : null),
        el('div', {},
          panel('The 100', `${st.secured} secured`, markMap(p, r)),
          run && run.p === p.id ? btn('Return to timed run', () => go({ name: 'run', pack: p.id })) : null,
          nx ? btn(`Engage Q${nx.n} · ${nx.topic}`, () => openQ(p, nx)) : null,
          run ? null : timedBtn,
          el('ul', { class: 'fm-qs' }, p.questions.map((q) => el('li', {}, btn([el('b', {}, q.n), el('span', {}, q.topic), el('em', { class: `s-${C.qState(q, r[q.id])}` }, r[q.id] ? `${r[q.id].s}/${q.marks}` : `${q.marks} pts`)], () => openQ(p, q), 'fm-qrow')))))),
    ];
  }

  // ---------- one question ----------
  function openQ(p, q) { work = { id: p.id + q.id, phase: 'review', hints: 0, ticks: q.scheme.map(() => false), why: null, advice: '', photos: [], since: Date.now(), via: 'self', busy: false, note: '' }; go({ name: 'q', pack: p.id, q: q.id }); }
  function plot() {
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
  function question() {
    const p = packById(view.pack), q = p && p.questions.find((x) => x.id === view.q);
    if (!q) return [top('Question', true), el('p', { class: 'fm-empty' }, 'Loading…')];
    if (!work || work.id !== p.id + q.id) work = { id: p.id + q.id, phase: 'review', hints: 0, ticks: q.scheme.map(() => false), why: null, advice: '', photos: [], since: Date.now(), via: 'self', busy: false, note: '' };
    const w = work, i = p.questions.indexOf(q), next = p.questions[i + 1];
    const phase = (n) => { w.phase = n; paint(); root.scrollTop = 0; };
    const STEPS = [['review', 'Review'], ['solve', 'Solve'], ['check', 'Check'], ['full', 'Full marks']];
    const at = STEPS.findIndex((s) => s[0] === w.phase);
    const out = [top(`Q${q.n} · ${i + 1} of ${p.questions.length}`, true),
      el('ol', { class: 'fm-steps' }, STEPS.map(([, label], k) => el('li', { class: k < at ? 'past' : k === at ? 'now' : '' }, label))),
      el('section', { class: 'fm-problem' }, el('header', {}, el('span', {}, q.topic), el('b', {}, `${q.marks} marks`)), el('p', { class: 'fm-tex', tex: q.q }))];
    if (w.phase === 'review') {
      out.push(panel('Review', 'Know this first', el('ul', { class: 'fm-list' }, q.review.map((t) => el('li', { class: 'fm-tex', tex: t })))),
        btn('I am ready. Start solving', () => { w.since = Date.now(); phase('solve'); }),
        btn('I already solved it. Mark it', () => phase('check'), 'fm-btn ghost'));
    }
    if (w.phase === 'solve') {
      out.push(el('div', { class: 'fm-watch' }, el('span', {}, 'On paper · untimed'), el('b', { 'data-since': w.since }, '0:00:00')),
        panel('Solving tips', `${w.hints}/${q.tips.length} opened`, el('ol', { class: 'fm-hints' }, q.tips.map((t, k) => k < w.hints ? el('li', { class: 'fm-tex', tex: t }) : null)),
          w.hints < q.tips.length ? btn(`Open hint ${w.hints + 1}`, () => { w.hints++; paint(); }, 'fm-btn ghost') : null),
        btn('Done. Check my solution', () => phase('check')));
    }
    if (w.phase === 'check') {
      const score = C.scoreOf(q, w.ticks);
      const runScan = async () => {
        if (w.busy || !w.photos.length) return;
        w.busy = true; w.note = 'Scanning your page… this takes a few seconds.'; paint();
        try {
          const mod = await import('./scan.js');
          const res = await mod.scan(config, w.photos, q);
          Object.assign(w, { ticks: res.ticks, why: res.why, advice: res.advice, via: 'scan', note: res.unreadable ? 'Unreadable: ' + res.unreadable : 'Scanned. Check each line and correct anything it misread.' });
        } catch (e) {
          let mod = null; try { mod = await import('./scan.js'); } catch { /* offline */ }
          w.note = mod ? mod.friendly(e) : 'Could not load the scanner. Check the connection.';
        }
        w.busy = false; if (!dead && work === w) paint();
      };
      const pick = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
      pick.addEventListener('change', async () => {
        const files = [...pick.files].slice(0, 3);
        if (!files.length) return;
        w.note = 'Photo received. Preparing it…'; w.busy = true; paint();
        try {
          const { shrink } = await import('./scan.js');
          w.photos = await Promise.all(files.map(shrink));
        } catch { w.photos = []; w.busy = false; w.note = 'Could not open that photo. Try a screenshot or take it again.'; paint(); return; }
        w.busy = false; paint(); runScan();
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
        const rec = { s: score, h: w.hints, at: Date.now(), via: w.via };
        w.final = rec; finished++; phase('full');
        await put({ q: { [p.id]: { [q.id]: rec } } });
      }));
    }
    if (w.phase === 'full') {
      const rec = w.final, st = C.qState(q, rec), lost = q.scheme.filter((_, k) => !w.ticks[k]);
      out.splice(2, 0, el('section', { class: `fm-verdict s-${st}` }, el('b', {}, `${rec.s}/${q.marks}`), el('span', {}, STATE[st])));
      if (lost.length) out.push(panel('Marks you left', `-${q.marks - rec.s}`, el('ul', { class: 'fm-list bad' }, lost.map((l) => el('li', { class: 'fm-tex', tex: l.t })))));
      if (q.keyfix) out.push(panel('Answer key warning', 'Verified', el('p', { class: 'fm-tex', tex: q.keyfix })));
      out.push(panel('Full-mark solution', `${q.marks}/${q.marks}`, el('ol', { class: 'fm-sol' }, q.solution.map((s) => el('li', { class: 'fm-tex', tex: s }))), q.plot ? plot() : null,
        el('p', { class: 'fm-answer' }, el('span', {}, 'Answer'), el('b', { class: 'fm-tex', tex: q.answer }))),
      panel('Trap', 'Remember', el('p', { class: 'fm-tex', tex: q.trap })),
      next ? btn(`Next: Q${next.n} · ${next.topic}`, () => { work = null; swap({ ...view, q: next.id }); }) : null,
      el('div', { class: 'fm-two' }, btn('Redo this one', () => { work = null; paint(); root.scrollTop = 0; }, 'fm-btn ghost'), btn('War room', () => { work = null; swap({ name: 'war', course: p.course }); }, 'fm-btn ghost')));
    }
    return out;
  }

  // ---------- timed run ----------
  async function startRun(p) {
    const start = Date.now();
    go({ name: 'run', pack: p.id });
    await put({ run: { p: p.id, start, stop: 0 } });
  }
  let marking = null;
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
      return [top(p.code, true),
        el('section', { class: 'fm-clock' }, el('span', {}, 'Time remaining'), el('b', { 'data-deadline': run.start + p.minutes * 60e3 }, '0:00:00'), el('small', {}, 'Paper and pen only. No hints, no calculator.')),
        el('div', { class: 'fm-sheet' }, p.questions.map((q) => el('section', { class: 'fm-problem' }, el('header', {}, el('span', {}, `Question ${q.n}`), el('b', {}, `${q.marks} marks`)), el('p', { class: 'fm-tex', tex: q.q })))),
        down, abort];
    }
    if (!marking || marking.start !== run.start) marking = { start: run.start, ticks: {} };
    const total = p.questions.reduce((n, q) => n + C.scoreOf(q, marking.ticks[q.id] || []), 0);
    const used = Math.round((run.stop - run.start) / 60e3);
    const file = btn(`File report · ${total}/100`, () => {
      file.disabled = true;
      const at = Date.now(), q = {};
      for (const x of p.questions) q[x.id] = { s: C.scoreOf(x, marking.ticks[x.id] || []), h: 0, at, via: 'timed' };
      finished++;
      put({ q: { [p.id]: q }, run: null }, { run: { p: p.id, at, score: total, used }, course: p.course });   // saves offline too
      toast(`Report filed: ${total}/100 in ${used} min.`); marking = null;
      swap({ name: 'war', course: p.course });
    });
    return [top('Mark the run', true),
      el('section', { class: 'fm-clock' }, el('span', {}, `${used} of ${p.minutes} minutes used`), el('b', {}, `${total}/100`), el('small', {}, used > p.minutes ? `${used - p.minutes} minutes over time.` : 'Tick only what is on your page.')),
      ...p.questions.map((q) => {
        const t = (marking.ticks[q.id] ||= q.scheme.map(() => false));
        return el('details', { class: 'fm-mark', open: marking.openId === q.id }, el('summary', { on: (e) => { e.preventDefault(); marking.openId = marking.openId === q.id ? null : q.id; const y = root.scrollTop; paint(); root.scrollTop = y; } }, el('span', {}, `Q${q.n} · ${q.topic}`), el('b', {}, `${C.scoreOf(q, t)}/${q.marks}`)),
          el('div', {}, el('p', { class: 'fm-tex', tex: q.q }), el('ul', { class: 'fm-scheme' }, q.scheme.map((l, k) => el('li', {}, el('button', { type: 'button', 'aria-pressed': t[k] ? 'true' : 'false', on: () => { t[k] = !t[k]; const y = root.scrollTop; paint(); root.scrollTop = y; } }, el('i', {}), el('span', { class: 'fm-tex', tex: l.t }), el('b', {}, `+${l.m}`))))),
            el('p', { class: 'fm-answer' }, el('span', {}, 'Answer'), el('b', { class: 'fm-tex', tex: q.answer }))));
      }), file];
  }

  const VIEWS = { war, brief, q: question, run: runView };
  function paint() {
    if (dead) return;
    page.dataset.view = view.name;
    page.replaceChildren(...VIEWS[view.name]().flat().filter(Boolean));
    tick();
  }
  // Called whenever app data changes. A question in progress is left alone so ticks and photos never jump.
  function update() {
    const sig = JSON.stringify([S().data.finals && S().data.finals.updatedAt, finals().map((f) => f.code + f.date), fm(), !!S().data.week]);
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
