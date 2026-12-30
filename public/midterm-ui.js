// The timed part of a midterm session, full screen in the app's own look: a closed-book set against the clock, its last tenth
// for checking only, then marking with a reason for every miss. Runs on Finals Mode's engine (finals/core.js, finals/scan.js).
// The run is saved as it goes, so a reload or another device picks it up where it was. Loaded on first use.
import { STAGES, buildSession, markRun, runPhase, sessionInfo, tagged, toPack } from './midterm.js';
import { joinWords, midById, plural, runOf, tagRows } from './midterm-view.js';
import { WHY } from './review.js';
import { isMC, mcKey, mcTicks, scoreOf } from './finals/core.js';
import { setTex, texReady } from './ascent/tex.js';
import { COLORS } from './courses.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OLD_MIN = { find: 20, fix: 30, reh: 40 };
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const CHECKS = ['Signs and units on every line.', 'Did you answer what was asked?', 'Does the size of the answer make sense?'];

// h: { state(), save(patch), saveQuiz(res, id), logTime(entry), banner(text), config, sparks(x, y, n, spread), calm, onExit() }. from: when the session began; plan: what buildSession gave for it.
export function openMidterm(sid, h, { from = Date.now(), plan = null } = {}) {
  const info = sessionInfo(sid), now = () => Date.now(), x = midById(h.state(), info.mid, now());
  const root = document.createElement('div'); root.id = 'mt'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', `${info.code} timed set`);
  root.style.setProperty('--c', COLORS[info.code] || '#f0c068'); document.getElementById('app').appendChild(root);
  let run = runOf(h.state()), set, pack, screen = '', at = 0, tick = 0, shown = '', marks = { ticks: {}, why: {} }, photo = {}, tags = {}, opened = now(), openK = '', result = null, closed = false;
  if (run && run.sid !== sid) run = null;
  if (run) {
    set = { stage: info.stage, min: run.min, timed: run.min, check: run.check, set: restore(run.set) };
    marks = run.marks || marks; tags = run.tags || {};
  } else set = plan || buildSession(info.stage, x.ctx);
  pack = toPack(set, { id: sid, course: info.code });
  const topics = x.topics.filter((t) => x.m.tested.includes(t.k));

  // A stored run keeps only ids; the questions come from the published pool.
  function restore(ids) {
    const P = x.ctx.pool;
    return ids.map(([id, k]) => { const b = id.split('~')[0], topic = (P.topics[k] || {}).topic || ''; return P.papers[b] ? { t: 'paper', p: P.papers[b], k, topic, id } : P.qs[b] ? { t: 'q', q: P.qs[b], k, topic, id } : null; }).filter(Boolean);
  }
  const keep = () => h.save({ run: JSON.stringify({ ...run, marks, tags }) });
  const html = (s) => { root.innerHTML = s; root.scrollTop = 0; const box = root.firstElementChild; if (box && !h.calm) box.classList.add('in'); };
  // Text that may hold $math$ is drawn after the page is; plain text needs nothing.
  function tex(el, text) { if (!el) return; el.textContent = text; if (/\$/.test(text)) texReady().then(() => { if (el.isConnected) setTex(el, text); }); }

  // ---------- before ----------
  function intro() {
    screen = 'intro';
    const n = pack.questions.length, paper = pack.questions.filter((q) => !isMC(q)).length, what = { find: 'One mixed set to see where you stand.', fix: 'Now the same topics against the clock.', reh: 'Treat it like the real one.' }[info.stage];
    html(`<div class="mtbox"><p class="mtop">${esc(info.code)} · ${esc(STAGES[info.stage].title)}</p><h2>${n ? `${plural(n, 'question')}, ${set.timed} minutes` : 'Use an old midterm'}</h2>
      <p>${n ? `${what} Closed book${paper ? `, ${plural(paper, 'problem')} on paper` : ''}. The last ${set.check === 1 ? 'minute is' : `${set.check} minutes are`} only for checking.` : `There are no stored questions on these topics yet. Take an old midterm or your homework set, closed book, for ${OLD_MIN[info.stage]} minutes.`}</p>
      ${n && set.thin ? `<p class="mnote">This is short because few questions are stored on these topics so far. An old midterm fills the full ${OLD_MIN[info.stage]} minutes.</p>` : ''}
      <div class="peek-actions"><button class="primary" data-m="start">Start the clock</button>${n && set.thin ? '<button class="glass" data-m="old">Use an old midterm</button>' : ''}<button class="glass" data-m="leave">Not now</button></div></div>`);
  }
  function start(old) {
    if (old || !pack.questions.length) { set = { ...set, set: [], timed: OLD_MIN[info.stage], check: OLD_MIN[info.stage] / 10 }; pack = toPack(set, { id: sid, course: info.code }); }
    run = { sid, from, start: now(), min: set.timed, check: set.check, set: set.set.map((s) => [s.id, s.k]), picks: {}, old: !set.set.length };
    at = 0; keep(); work();
  }

  // ---------- the clock ----------
  const typedOf = (q) => (typeof run.picks[q.id] === 'string' ? run.picks[q.id] : '');
  const bar = () => `<div class="mbar"><b class="mclock" role="timer"></b><span class="mphase"></span><button class="mleave" data-m="leave">Leave</button></div>`;
  function beat() {
    if (!run || run.stop || !['work', 'check'].includes(screen)) return;
    const p = runPhase(run, now());
    if (p.p === 'mark') { run.stop = p.stop; run.chk ||= { at: p.chk, picks: { ...run.picks } }; keep(); h.banner('Time. Pens down.'); return mark(0); }
    const c = root.querySelector('.mclock'), left = mmss(p.end - now()); if (c && c.textContent !== left) c.textContent = left;
    const ph = root.querySelector('.mphase'), text = p.p === 'check' ? 'Checking time' : `checking starts at ${mmss(run.check * 60e3)}`; if (ph && ph.textContent !== text) ph.textContent = text;
    root.classList.toggle('chk', p.p === 'check');
    // Checking time never pulls him off a question: a line offers it, and he goes when he is ready.
    if (p.p === 'check' && screen === 'work') { if (!run.chk) { run.chk = { at: now(), picks: { ...run.picks } }; keep(); if (navigator.vibrate) navigator.vibrate([20, 60, 20]); } const n = root.querySelector('.mcheck'); if (n) n.hidden = false; }
  }
  const strip = () => `<div class="mstrip" role="group" aria-label="Questions">${pack.questions.map((q, i) => `<button data-m="go" data-i="${i}" class="${run.picks[q.id] != null ? 'ans' : ''}${i === at ? ' on' : ''}" aria-label="Question ${q.n}${run.picks[q.id] != null ? ', answered' : ''}"${i === at ? ' aria-current="true"' : ''}>${q.n}</button>`).join('')}</div>`;
  function work() {
    screen = 'work';
    if (run.old) {
      html(`<div class="mtbox">${bar()}<h2>Work on your old midterm</h2><p>Closed book, no phone. Use this screen only for the time.</p><p class="mcheck" hidden>Checking time. Finish the line you are on, then go back over everything.</p>
        <ul class="mchecks">${CHECKS.map((t) => `<li>${t}</li>`).join('')}</ul><div class="peek-actions"><button class="primary" data-m="finish">I'm done</button></div></div>`);
      return beat();
    }
    const q = pack.questions[at], mc = isMC(q), last = at === pack.questions.length - 1;
    html(`<div class="mtbox">${bar()}${strip()}<p class="mcheck" hidden>Checking time. Finish this one, then <button class="mlink" data-m="check">go over your answers</button></p>
      <p class="mtop">${mc ? 'Pick one' : `On paper, ${plural(q.marks, 'mark')}`}</p><h2 class="mq${mc ? '' : ' long'}"></h2>
      ${mc ? `<div class="mopts">${q.choices.map((c, i) => `<button class="opt${run.picks[q.id] === i ? ' on' : ''}" data-m="pick" data-i="${i}" aria-pressed="${run.picks[q.id] === i}"></button>`).join('')}</div>` : `<label class="typed">Your answer<input data-q="${esc(q.id)}" value="${esc(typedOf(q))}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200"></label>`}
      <div class="peek-actions"><button class="primary" data-m="${last ? 'check' : 'next'}">${last ? 'Check my answers' : 'Next'}</button>${at ? '<button class="glass" data-m="prev">Back</button>' : ''}</div></div>`);
    tex(root.querySelector('.mq'), q.q); if (mc) root.querySelectorAll('.mopts .opt').forEach((b, i) => tex(b, q.choices[i]));
    beat(); const on = root.querySelector('.mstrip .on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  function check() {
    screen = 'check'; if (!run.chk) { run.chk = { at: now(), picks: { ...run.picks } }; keep(); }
    const open = pack.questions.filter((q) => run.picks[q.id] == null).length;
    html(`<div class="mtbox">${bar()}<h2>Go over your answers</h2><ul class="mchecks">${CHECKS.map((t) => `<li>${t}</li>`).join('')}</ul>${open ? `<p class="mnote">${plural(open, 'question')} without an answer.</p>` : ''}
      <ul class="mlist">${pack.questions.map((q, i) => `<li><button data-m="go" data-i="${i}"><i>${q.n}</i><span class="lq"></span><em>${run.picks[q.id] == null ? 'Empty' : isMC(q) ? 'abcd'[run.picks[q.id]].toUpperCase() : esc(typedOf(q).slice(0, 24)) || 'On paper'}</em></button></li>`).join('')}</ul>
      <div class="peek-actions"><button class="primary" data-m="finish">Finish and mark</button></div></div>`);
    root.querySelectorAll('.lq').forEach((el, i) => tex(el, pack.questions[i].q)); beat();
  }
  function finish() { run.stop = Math.min(now(), run.start + run.min * 60e3); run.chk ||= { at: now(), picks: { ...run.picks } }; keep(); mark(0); }

  // ---------- marking ----------
  const toMark = () => pack.questions.filter((q) => !isMC(q) || !mcTicks(q, run.picks[q.id])[0]);
  const ticksOf = (q) => marks.ticks[q.id] || q.scheme.map(() => false);
  function mark(i) {
    root.classList.remove('chk');
    if (run.old) return oldMark();
    const todo = toMark(); if (i >= todo.length) return report();
    screen = 'mark'; at = i; const q = todo[i], mc = isMC(q), t = ticksOf(q), got = mc ? 0 : scoreOf(q, t), full = got >= q.marks, pic = photo[q.id] || {};
    html(`<div class="mtbox"><p class="mtop">Marking ${i + 1} of ${todo.length}${q.topic ? ` · ${esc(q.topic)}` : ''}</p><h2 class="mq${mc ? '' : ' long'}"></h2>
      ${mc ? `<div class="mopts">${q.choices.map((c, n) => (n === mcKey(q) || n === run.picks[q.id] ? `<div class="opt ${n === mcKey(q) ? 'right' : 'wrong'}" data-n="${n}"></div>` : '')).join('')}</div>${run.picks[q.id] == null ? '<p class="mnote">You left this one empty.</p>' : ''}<p class="msol"></p>`
        : `<p class="mnote">${typedOf(q) ? `You typed: ${esc(typedOf(q))}` : 'You typed no answer.'}</p><p class="mans"></p><p class="muted">Tick each step that is in your work.</p><ul class="mlines">${q.scheme.map((l, n) => `<li><button data-m="tick" data-i="${n}" aria-pressed="${!!t[n]}"><i></i><span></span></button>${(pic.why || [])[n] ? `<small>${esc(pic.why[n])}</small>` : ''}</li>`).join('')}</ul>
          <div class="acts"><button class="act" data-m="all">All of it</button><label class="act mphoto">${pic.busy ? 'Reading your photo' : 'Mark from a photo'}<input type="file" accept="image/*" multiple${pic.busy ? ' disabled' : ''}></label></div>${pic.note ? `<p class="mnote" role="status">${esc(pic.note)}</p>` : ''}`}
      ${mc || !full ? `<div class="whys"><p>${marks.why[q.id] ? `Next time: ${esc(WHY[marks.why[q.id]].next)}.` : 'What happened?'}</p>${Object.entries(WHY).map(([w, y]) => `<button data-m="why" data-w="${w}" aria-pressed="${marks.why[q.id] === w}">${esc(y.n)}</button>`).join('')}</div>` : ''}
      <div class="peek-actions"><button class="primary" data-m="marked">${i === todo.length - 1 ? 'See the result' : 'Next'}</button></div></div>`);
    tex(root.querySelector('.mq'), q.q);
    if (mc) { root.querySelectorAll('.mopts .opt').forEach((b) => tex(b, q.choices[Number(b.dataset.n)])); tex(root.querySelector('.msol'), q.solution[0] || ''); }
    else { tex(root.querySelector('.mans'), `Answer: ${q.answer}`); root.querySelectorAll('.mlines button span').forEach((el, n) => tex(el, q.scheme[n].t)); }
  }
  // Same screen, new marks: no slide-in and no jump to the top.
  const remark = () => { const y = root.scrollTop; mark(at); root.firstElementChild.classList.remove('in'); root.scrollTop = y; };
  async function fromPhoto(files) {
    const q = toMark()[at]; if (!files.length || !q) return;
    photo[q.id] = { busy: true }; remark();
    let mod = null, out;
    try {
      mod = await import('./finals/scan.js');
      const r = await mod.scan(h.config, await Promise.all([...files].slice(0, 3).map(mod.shrink)), q);
      marks.ticks[q.id] = r.ticks; out = { why: r.why, note: r.unreadable ? `Could not read: ${r.unreadable}` : r.advice || 'Marked from your photo. Change any line that is wrong.' }; keep();
    } catch (e) { out = { note: mod ? mod.friendly(e) : 'Could not load the scanner. Tick the steps yourself.' }; }
    photo[q.id] = out; if (!closed && screen === 'mark' && toMark()[at] === q) remark();
  }
  function oldMark() {
    screen = 'old';
    html(`<div class="mtbox"><h2>Mark it with the key</h2><p>${topics.length ? 'Then tap each topic that cost you marks and say why. The next session starts with those.' : 'Topics fill in from your lectures, so there is nothing to tag here yet.'}</p>${tagRows(topics, tags, openK)}<div class="peek-actions"><button class="primary" data-m="tagged">${Object.keys(tags).length ? 'Save' : 'Nothing lost'}</button></div></div>`);
  }
  const reold = () => { const y = root.scrollTop; oldMark(); root.firstElementChild.classList.remove('in'); root.scrollTop = y; };

  // ---------- the result ----------
  function save(r) {
    const end = now(), used = Math.max(1, Math.round((run.stop - run.start) / 60e3)), n = Object.keys(r.res).length;
    if (n) h.saveQuiz(r.res);
    h.save({ run: null, log: { [sid]: { at: end, score: r.score || 0, total: r.total || 0, saved: r.saved || 0, why: r.why || {}, used, min: run.min } } }, sid);
    // Time worked: the part before the set, the set, and the marking of this visit. A break before marking doesn't count.
    const ms = Math.min(45 * 60e3, run.start - run.from) + (run.stop - run.start) + Math.min(20 * 60e3, end - Math.max(run.stop, opened));
    h.logTime({ s: run.from, m: Math.max(1, Math.round(ms / 60e3)), p: 0, c: info.code, t: `${info.code}: ${STAGES[info.stage].title}`, i: sid, f: 1 });
    result = { ...r, used }; run = null;
  }
  const NEXT = { find: 'The next sessions start with the gaps you just found.', reh: 'The next sessions fix what you just found.', fix: 'The next session is built from what is still open.' };
  function report() {
    screen = 'report'; const min = run.min, r = markRun(pack, set, run, marks, now()); save(r);
    const pct = r.score / Math.max(1, r.total), len = 2 * Math.PI * 52, why = Object.entries(r.why).map(([w, n]) => `${n} ${{ slip: n === 1 ? 'slip' : 'slips', forgot: 'forgotten', idea: 'not understood', method: 'wrong method' }[w]}`);
    const missed = [...new Set(Object.values(r.res).filter((a) => !a.ok).map((a) => (x.ctx.pool.topics[a.k] || {}).topic).filter(Boolean))];
    const lines = [`Used ${result.used} of ${min} min.`, r.saved ? `Checking fixed ${plural(r.saved, 'answer')}.` : '', why.length ? `Lost marks: ${joinWords(why)}.` : '', missed.length ? `Still open: ${joinWords(missed.length > 4 ? [...missed.slice(0, 3), `${missed.length - 3} more`] : missed)}.` : 'Nothing open on these topics.', NEXT[info.stage]].filter(Boolean);
    html(`<div class="mtbox mres"><div class="qring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="t" cx="60" cy="60" r="52"/><circle class="v" cx="60" cy="60" r="52" style="stroke-dasharray:${len};stroke-dashoffset:${len}"/></svg><b>${r.score}/${r.total}</b></div>
      <h2>${pct === 1 ? 'Every mark.' : pct >= 0.8 ? 'Close to all of it.' : pct >= 0.5 ? 'Now you know what to fix.' : 'Better to find this now.'}</h2><ul class="mrep">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul><div class="peek-actions"><button class="primary" data-m="done">Done</button></div></div>`);
    const v = root.querySelector('.v'); requestAnimationFrame(() => requestAnimationFrame(() => { v.style.strokeDashoffset = len * (1 - pct); }));
    if (pct === 1 && !h.calm) setTimeout(() => h.sparks(innerWidth / 2, innerHeight * 0.36, 36, 190), 900);
  }

  // ---------- taps ----------
  function close() { if (closed) return; closed = true; clearInterval(tick); document.removeEventListener('visibilitychange', beat); document.body.classList.remove('mt'); setTimeout(() => root.remove(), h.calm ? 0 : 450); h.onExit(); }
  const ACT = {
    start: () => start(false), old: () => start(true), done: close,
    leave: () => { if (run) h.banner(run.stop ? 'Your marking is saved. Resume from the card on Today.' : 'The clock keeps running. Resume from the card on Today.'); close(); },
    go: (b) => { at = Number(b.dataset.i); work(); }, next: () => { at += 1; work(); }, prev: () => { at -= 1; work(); }, check, finish,
    pick: (b) => { const q = pack.questions[at], n = Number(b.dataset.i); run.picks = { ...run.picks, [q.id]: n }; keep(); root.querySelectorAll('.mopts .opt').forEach((o, i) => { o.classList.toggle('on', i === n); o.setAttribute('aria-pressed', String(i === n)); }); root.querySelector('.mstrip .on').classList.add('ans'); if (navigator.vibrate) navigator.vibrate(8); },
    tick: (b) => { const q = toMark()[at], t = [...ticksOf(q)], n = Number(b.dataset.i); t[n] = !t[n]; marks.ticks[q.id] = t; if (t.every(Boolean)) delete marks.why[q.id]; keep(); remark(); },
    all: () => { const q = toMark()[at]; marks.ticks[q.id] = q.scheme.map(() => true); delete marks.why[q.id]; keep(); remark(); },
    why: (b) => { marks.why[toMark()[at].id] = b.dataset.w; keep(); remark(); }, marked: () => mark(at + 1),
    tagged: () => { save({ res: tagged(`${sid}-old`, tags, now()) }); h.banner('Saved.'); close(); },
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || closed) return; e.stopPropagation();
    if (b.dataset.m && ACT[b.dataset.m]) return ACT[b.dataset.m](b);
    if (b.dataset.mt === 'tag') { openK = openK === b.dataset.k ? '' : b.dataset.k; return reold(); }
    if (b.dataset.mt === 'why') { if (tags[b.dataset.k] === b.dataset.w) delete tags[b.dataset.k]; else tags[b.dataset.k] = b.dataset.w; openK = ''; keep(); return reold(); }
  });
  // A typed answer to a paper problem, kept as he writes.
  let saving = 0;
  root.addEventListener('input', (e) => {
    const q = e.target.dataset.q, text = e.target.value.trim(); if (!q || !run) return; e.stopPropagation();
    run.picks = { ...run.picks }; if (text) run.picks[q] = text; else delete run.picks[q];
    root.querySelector('.mstrip .on').classList.toggle('ans', !!text); clearTimeout(saving); saving = setTimeout(() => { if (run) keep(); }, 900);
  });
  root.addEventListener('change', (e) => { if (e.target.type === 'file') fromPhoto(e.target.files); });
  tick = setInterval(beat, 250); document.addEventListener('visibilitychange', beat);
  document.body.classList.add('mt');
  if (!run) intro(); else if (run.stop) mark(0); else { const p = runPhase(run, now()); if (p.p === 'mark') { run.stop = p.stop; run.chk ||= { at: p.chk, picks: { ...run.picks } }; keep(); mark(0); } else if (run.chk && !run.old) check(); else work(); }
  return { close };
}
