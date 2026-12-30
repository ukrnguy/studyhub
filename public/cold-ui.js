// Cold Start, full screen in the app's own look and calm on purpose: one problem at a time, a thin line that fills instead of a
// countdown, marks only at the end, and a hard stop. The rules are in cold.js. It saves as it goes, so a reload or another
// device picks it up where it was. Loaded on first use; it shares the timed set's screen styles (#mt in scenic.css).
import { COLD, answersMatch, checkMin, coldPhase, countedOf, markCold, sentence } from './cold.js';
import { WHY } from './review.js';
import { scoreOf } from './finals/core.js';
import { setTex, texReady } from './ascent/tex.js';
import { COLORS } from './courses.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CHECKS = ['Units on every number.', 'Signs and powers of ten.', 'Did you answer what was asked?'];

// s: { id, min, set, run }. run: one that is still going, or null. h: { save(patch, doneId, quiz), logTime(entry), banner(text), calm, onExit() }.
export function openCold({ id, min, set, run }, h) {
  const now = () => Date.now(), root = document.createElement('div');
  root.id = 'mt'; root.className = 'cold'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Cold Start');
  root.style.setProperty('--c', COLORS[COLD.code] || '#f0c068'); document.getElementById('app').appendChild(root);
  const opened = now(); let screen = '', at = 0, todo = [], marks = (run && run.marks) || { ticks: {}, why: {} }, closed = false, saving = 0;

  const store = () => { clearTimeout(saving); saving = 0; h.save({ run: JSON.stringify({ ...run, marks }) }); };
  const soon = () => { clearTimeout(saving); saving = setTimeout(store, 900); };
  const html = (s) => { root.innerHTML = s; root.scrollTop = 0; if (!h.calm) root.firstElementChild.classList.add('in'); };
  function tex(el, text) { if (!el) return; el.textContent = text; if (/\$/.test(text)) texReady().then(() => { if (el.isConnected) setTex(el, text); }); }
  const top = (stop = true) => `<div class="csbar"><div class="cline" role="progressbar" aria-label="Time used" aria-valuemin="0" aria-valuemax="100"><i></i></div>${stop ? '<button class="mleave" data-m="stop">Stop here</button>' : ''}</div>`;
  const field = (p) => `<label class="typed">Your answer<input data-p="${esc(p.id)}" value="${esc(run.typed[p.id] || '')}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200" enterkeyhint="next"></label>`;

  function intro() {
    screen = 'intro';
    html(`<div class="mtbox"><p class="mtop">${esc(COLD.code)} · Cold Start</p><h2>${set.length > 1 ? `${min} minutes, notes closed` : 'One problem, notes closed'}</h2>
      <p>${set.length > 1 ? 'A few problems from earlier weeks. The first one is the friendliest.' : `About ${min} minutes, and then you are done for the week.`} Work on paper and type your final answer. A calculator and the data sheet are fine.</p>
      <p>It stops by itself, and the marks come at the end.</p>
      <div class="peek-actions"><button class="primary" data-m="start">Begin</button><button class="glass" data-m="close">Not now</button></div></div>`);
  }
  function start() { run = { id, start: now(), min, check: checkMin(min), set, typed: {}, seen: 1 }; at = 0; store(); work(); }

  // ---------- working ----------
  const primary = () => { const p = run.set[at], last = at === run.set.length - 1, late = coldPhase(run, now()).p === 'check'; return last || late ? ['check', 'Check my answers'] : ['next', run.typed[p.id] ? 'Next' : 'Leave it empty and go on']; };
  function work() {
    screen = 'work'; const p = run.set[at];
    html(`<div class="mtbox cwork">${top()}<p class="ccheck" role="status" hidden></p>
      <p class="mtop">Problem ${at + 1} of ${run.set.length}</p><div class="mq long cq"></div>${p.given ? '<p class="mnote cgiven"></p>' : ''}${field(p)}
      <div class="peek-actions"><button class="primary cgo"></button></div></div>`);
    tex(root.querySelector('.cq'), p.q); if (p.given) tex(root.querySelector('.cgiven'), p.given);
    beat();
  }
  function beat() {
    if (!run || run.stop || !['work', 'check'].includes(screen)) return;
    const s = coldPhase(run, now());
    if (s.p === 'mark') { run.stop = s.stop; store(); return mark(0); }
    const line = root.querySelector('.cline'); if (line) { line.firstElementChild.style.width = `${s.pct}%`; line.setAttribute('aria-valuenow', Math.round(s.pct)); }
    if (screen !== 'work') return;
    // Said once, quietly. He is never pulled off the line he is writing.
    const note = root.querySelector('.ccheck'); if (s.p === 'check' && note.hidden) { note.hidden = false; note.textContent = `Last ${run.check === 1 ? 'minute' : `${run.check} minutes`}. Finish your line, then check units and signs.`; }
    const go = root.querySelector('.cgo'), [m, label] = primary(); if (go.textContent !== label) { go.dataset.m = m; go.textContent = label; }
  }
  function check() {
    screen = 'check'; run.checked = 1; store();
    html(`<div class="mtbox">${top(false)}<h2>One last look</h2><ul class="mchecks">${CHECKS.map((t) => `<li>${t}</li>`).join('')}</ul>
      ${run.set.slice(0, run.seen).map((p) => `<div class="cpast"><p></p>${field(p)}</div>`).join('')}<div class="peek-actions"><button class="primary" data-m="finish">Mark it</button></div></div>`);
    root.querySelectorAll('.cpast p').forEach((el, i) => tex(el, run.set[i].q)); beat();
  }
  function finish() { run.stop = Math.min(now(), run.start + run.min * 60e3); store(); mark(0); }

  // ---------- marking ----------
  function mark(i) {
    todo = countedOf(run);
    if (!todo.length) { h.save({ run: null }); h.banner('Nothing to mark. It waits until Sunday if you want it.'); return close(); }
    if (i >= todo.length) return report();
    screen = 'mark'; at = i; const p = todo[i], typed = run.typed[p.id] || '', same = answersMatch(typed, p.num);
    const t = marks.ticks[p.id] ||= p.scheme.map(() => same), full = scoreOf(p, t) >= p.marks;
    html(`<div class="mtbox"><p class="mtop">Marking ${i + 1} of ${todo.length} · ${esc(p.topic)}</p><div class="mq long cq"></div>
      <dl class="cans"><div><dt>You</dt><dd>${typed ? esc(typed) : 'Left empty'}</dd></div><div><dt>Answer</dt><dd class="cright"></dd></div></dl>
      <p class="muted">${same ? 'Your numbers match. Untick a step that is not on your page.' : 'Tick each step that is on your page.'}</p>
      <ul class="mlines">${p.scheme.map((l, n) => `<li><button data-m="tick" data-i="${n}" aria-pressed="${!!t[n]}"><i></i><span></span><em>${l.m}</em></button></li>`).join('')}</ul>
      ${full ? '' : `<div class="whys"><p>${marks.why[p.id] ? 'Noted.' : 'What happened? You can skip this.'}</p>${Object.entries(WHY).map(([w, y]) => `<button data-m="why" data-w="${w}" aria-pressed="${marks.why[p.id] === w}">${esc(y.n)}</button>`).join('')}</div>`}
      <div class="peek-actions"><button class="primary" data-m="marked">${i === todo.length - 1 ? 'See the result' : 'Next'}</button>${full ? '' : '<button class="glass" data-m="all">All of it</button>'}</div></div>`);
    tex(root.querySelector('.cq'), p.q); tex(root.querySelector('.cright'), p.a); root.querySelectorAll('.mlines button span').forEach((el, n) => tex(el, p.scheme[n].t));
  }
  const remark = () => { const y = root.scrollTop; soon(); mark(at); root.firstElementChild.classList.remove('in'); root.scrollTop = y; };

  function report() {
    screen = 'report'; clearTimeout(saving);
    const end = now(), r = markCold(run, marks, end), [score, ...rest] = sentence(r.items).split('. '), back = todo.filter((p, i) => p.again && r.items[i].s < r.items[i].m).length;
    h.save({ run: null, log: { [id]: { at: end, score: r.score, total: r.total, used: r.used, min: run.min, items: r.items } } }, id, r.quiz);
    const ms = (run.stop - run.start) + Math.min(15 * 60e3, end - Math.max(run.stop, opened));
    h.logTime({ s: run.start, m: Math.max(1, Math.round(ms / 60e3)), p: run.min, c: COLD.code, t: `${COLD.code}: Cold Start`, i: id, f: 1 });
    run = null;
    html(`<div class="mtbox"><p class="mtop">${esc(COLD.code)} · Cold Start</p><h2>${esc(score)}</h2><p>${esc(rest.join('. '))}</p>
      <ul class="cres">${r.items.map((i) => `<li><span>${esc(i.t)}</span><em>${i.s} of ${i.m}</em></li>`).join('')}</ul>
      <p class="muted">${back ? `${back === 1 ? 'The one you missed comes' : 'The ones you missed come'} back once, with new numbers. ` : ''}That is it for this week.</p>
      <div class="peek-actions"><button class="primary" data-m="close">Done</button></div></div>`);
  }

  // ---------- taps ----------
  function close() { if (closed) return; closed = true; clearInterval(tick); if (saving && run) store(); document.removeEventListener('visibilitychange', beat); document.body.classList.remove('mt'); setTimeout(() => root.remove(), h.calm ? 0 : 450); h.onExit(); }
  const ACT = {
    start, close, check, finish, stop: finish,
    next: () => { at += 1; run.seen = Math.max(run.seen, at + 1); store(); work(); },
    tick: (b) => { const p = todo[at], n = Number(b.dataset.i), t = marks.ticks[p.id] = [...marks.ticks[p.id]]; t[n] = !t[n]; if (t.every(Boolean)) delete marks.why[p.id]; remark(); },
    all: () => { const p = todo[at]; marks.ticks[p.id] = p.scheme.map(() => true); delete marks.why[p.id]; remark(); },
    why: (b) => { const p = todo[at]; if (marks.why[p.id] === b.dataset.w) delete marks.why[p.id]; else marks.why[p.id] = b.dataset.w; remark(); },
    marked: () => mark(at + 1),
  };
  root.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || closed) return; e.stopPropagation(); if (ACT[b.dataset.m]) ACT[b.dataset.m](b); });
  root.addEventListener('input', (e) => { const p = e.target.dataset.p; if (!p || !run) return; e.stopPropagation(); run.typed = { ...run.typed, [p]: e.target.value.trim() }; soon(); beat(); });
  root.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !e.target.dataset.p) return; e.preventDefault(); e.target.blur(); });
  const tick = setInterval(beat, 1000); document.addEventListener('visibilitychange', beat);
  document.body.classList.add('mt');
  if (!run) intro(); else if (run.stop || coldPhase(run, now()).p === 'mark') { run.stop ||= coldPhase(run, now()).stop; mark(0); } else if (run.checked) check(); else { at = run.seen - 1; work(); }
  return { close };
}
