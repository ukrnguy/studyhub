// Idle guard: study time only counts while there is real activity (a tap, key, scroll or typing), or a running timer or
// question being worked on paper. After a quiet spell it asks "Still studying?"; if nobody answers, credit stops at the
// moment it asked. A hidden page (other tab, app switched, phone locked) earns nothing.

export const LIMITS = {
  quiet: 5 * 60e3,     // plain browsing: credit stops 5 min after the last input
  paper: 20 * 60e3,    // running timer, or a question on paper: 20 min before asking
  exam: 45 * 60e3,     // a live timed run in Finals Mode: long stretches on paper are normal
  answer: 3 * 60e3,    // how long the question waits before time stops counting
  cap: 180 * 60e3,     // the most one session can earn without starting a fresh one
};

// Pure: how much of [from, now] counts. Only the part before `stopAt` (the moment the guard asked, or last input + allow)
// and never time the page spent hidden.
export function creditMs(from, now, { lastInput, allow, hidden = false }) {
  if (hidden) return 0;
  return Math.max(0, Math.min(now, lastInput + allow) - from);
}

// Pure: what the guard should be doing at `now`. 'on' counts; 'ask' shows the question (credit already stopped at askedAt
// unless answered); 'off' means nobody answered.
export function phase(now, lastInput, allow, answer = LIMITS.answer) {
  const askedAt = lastInput + allow;
  if (now < askedAt) return { state: 'on', askedAt };
  if (now < askedAt + answer) return { state: 'ask', askedAt };
  return { state: 'off', askedAt };
}

const INPUTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'input', 'scroll'];

// The stateful part. `allow()` gives the current quiet limit. Callbacks:
//   onAsk(askedAt)    the question appeared
//   onStop(askedAt)   no answer: time stopped counting at askedAt
//   onBack(gapMs)     input after a question; gapMs is the unanswered stretch that should now count (0 after a stop)
export function idleGuard({ allow, onAsk, onStop, onBack, now = () => Date.now(), doc = document }) {
  let last = now(), state = 'on', askedAt = 0, dead = false;
  const input = () => {
    if (dead) return;
    const t = now(), was = state;
    last = t; state = 'on';
    if (was === 'ask') onBack && onBack(Math.max(0, t - askedAt));
    else if (was === 'off') onBack && onBack(0);
  };
  const vis = () => { if (!doc.hidden) input(); };    // coming back to the page is activity
  for (const e of INPUTS) doc.addEventListener(e, input, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', vis);
  function check() {
    if (dead || doc.hidden) return state;
    const p = phase(now(), last, allow());
    if (state === 'on' && p.state !== 'on') { state = 'ask'; askedAt = p.askedAt; onAsk && onAsk(askedAt); }
    if (state === 'ask' && p.state === 'off') { state = 'off'; onStop && onStop(askedAt); }
    return state;
  }
  return {
    check,
    touch: input,
    get last() { return last; },
    get state() { return state; },
    stop() { dead = true; for (const e of INPUTS) doc.removeEventListener(e, input, { capture: true }); doc.removeEventListener('visibilitychange', vis); },
  };
}

// One small card shared by the timer and Finals Mode. show(text, sub, button, onYes); hide().
let card = null;
export function stillCard() {
  if (!card) {
    card = document.createElement('div');
    card.id = 'still-ask'; card.hidden = true; card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-live', 'polite');
    card.innerHTML = '<p class="sa-q"></p><p class="sa-sub"></p><button class="primary sa-yes"></button>';
    document.body.appendChild(card);
  }
  const yes = card.querySelector('.sa-yes');
  return {
    show(text, sub, button, onYes) {
      card.querySelector('.sa-q').textContent = text;
      card.querySelector('.sa-sub').textContent = sub || '';
      yes.textContent = button || 'Yes, still studying';
      yes.onclick = () => { card.hidden = true; onYes && onYes(); };
      card.hidden = false;
    },
    hide() { card.hidden = true; },
    get open() { return !card.hidden; },
  };
}

export const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
