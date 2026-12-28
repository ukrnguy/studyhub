// Answer tiles: a mastered card shows no options. Its answer is a line with gaps, filled from a tray of pieces.
// Pure module: no DOM. buildOf(card) gives { slots, tiles, tex(picks), right(picks) }, or null when a card can't be built
// (then the game shows its four options as usual).
//
// A formula is cut into factors and signs first; a short one is cut finer (cos | x), a long one coarser (whole fractions).
// The fractions, roots and powers stay in place as the shape to fill. A built formula is checked by its value, with a made-up
// number for every symbol, so fg'+f'g counts as well as f'g+fg'.

const FNS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth', 'ln', 'log', 'exp', 'det', 'dim'].map(f => '\\' + f));
const OPS = new Set(['\\lim', '\\sum', '\\int', '\\prod', '\\oint']);
const FIXED = new Set(['=', '\\cdot', '\\times', '\\cdots', '\\ldots', '\\dots']);
const SIGNS = new Set(['+', '-', '\\pm', '\\mp']);
const OPEN = { '(': ')', '[': ']', '\\{': '\\}', '\\lvert': '\\rvert', '\\langle': '\\rangle' };
const SKIP = /^(?:\\[,;!: ]|\\(?:displaystyle|left|right|[bB]igg?[lr]?|quad))$/;
const MIN = 3, MAX = 8; // gaps wanted; a formula past MAX even when cut coarsely keeps its options

const no = why => { throw new Error(why); };
const lex = s => (s.match(/\\[a-zA-Z]+|\\.|[^\s]/g) || []).filter(t => !SKIP.test(t));
const glue = ts => ts.reduce((s, t) => s + (/\\[a-zA-Z]+$/.test(s) && /^[a-zA-Z]/.test(t) ? ' ' : '') + t, '');

// ---------- cutting a formula ----------
function close(ts, i, a, b) { // index of the partner of ts[i]
  for (let d = 0, k = i; k < ts.length; k++) { if (ts[k] === a) d++; else if (ts[k] === b && !--d) return k; }
  return no('unbalanced');
}
const argAt = (ts, i) => { if (i >= ts.length) no('missing argument'); if (ts[i] !== '{') return [[ts[i]], i + 1]; const e = close(ts, i, '{', '}'); return [ts.slice(i + 1, e), e + 1]; };
const braced = ts => (ts.length === 1 ? glue(ts) : `{${glue(ts)}}`);
function scripts(ts, i) { // primes, ^, _ and ! that belong to what stands before them
  let head = '', sup = null;
  for (;;) {
    if (ts[i] === "'" || ts[i] === '!') { head += ts[i++]; continue; }
    if (ts[i] !== '^' && ts[i] !== '_') return { head, sup, tail: sup ? '^' + braced(sup) : '', i };
    const up = ts[i] === '^', [a, n] = argAt(ts, i + 1);
    if (up) { if (sup) no('two powers'); sup = a; } else head += '_' + braced(a);
    i = n;
  }
}
const slot = tex => ({ t: 'slot', tex });
function row(ts, lvl) {
  const out = []; let i = 0;
  const power = (base, s) => { // x^n is one piece, or two in a finely cut formula
    if (lvl < 2 || !s.sup || s.sup.includes('/')) return slot(base + s.head + s.tail);
    return { t: 'pow', b: slot(base + s.head), e: row(s.sup, lvl) };
  };
  while (i < ts.length) {
    const t = ts[i];
    if (SIGNS.has(t)) { out.push(slot(t)); i++; continue; }
    if (FIXED.has(t)) { out.push({ t: 'fix', tex: t }); i++; continue; }
    if (/^\\d?t?frac$/.test(t)) {
      const [a, j] = argAt(ts, i + 1), [b, k] = argAt(ts, j); i = k; if (ts[i] === '^') no('power of a fraction');
      out.push(lvl < 1 ? slot(`\\dfrac{${glue(a)}}{${glue(b)}}`) : { t: 'frac', a: row(a, lvl), b: row(b, lvl) }); continue;
    }
    if (t === '\\sqrt') {
      if (ts[i + 1] === '[') no('root index'); const [a, j] = argAt(ts, i + 1); i = j;
      out.push(lvl < 2 ? slot(`\\sqrt{${glue(a)}}`) : { t: 'sqrt', a: row(a, lvl) }); continue;
    }
    if (OPS.has(t)) { const s = scripts(ts, i + 1); out.push({ t: 'slot', tex: t + s.head + s.tail, op: true }); i = s.i; continue; }
    if (FNS.has(t) || t === '\\operatorname') {
      let f = t, j = i + 1; if (t === '\\operatorname') { const [a, k] = argAt(ts, j); f = `\\operatorname{${glue(a)}}`; j = k; }
      const s = scripts(ts, j); j = s.i; const from = j;
      if (j >= ts.length || SIGNS.has(ts[j])) { out.push(slot(f + s.head + s.tail)); i = j; continue; }
      if (OPEN[ts[j]]) j = scripts(ts, close(ts, j, ts[j], OPEN[ts[j]]) + 1).i;
      else if (/^\\d?t?frac$/.test(ts[j])) j = argAt(ts, argAt(ts, j + 1)[1])[1];
      else if (ts[j] === '\\sqrt') j = argAt(ts, j + 1)[1];
      else { while (/\d/.test(ts[j])) j++; if (j < ts.length && /^(?:[a-zA-Z]|\\[a-z]+)$/.test(ts[j]) && !FNS.has(ts[j])) j = scripts(ts, j + 1).i; }
      const a = ts.slice(from, j); i = j; if (!a.length) no('function of nothing');
      out.push(lvl < 2 ? slot(glue([f + s.head + s.tail, ...a])) : { t: 'fn', f: slot(f + s.head), e: s.sup ? row(s.sup, lvl) : null, a: row(a, lvl) }); continue;
    }
    if (OPEN[t]) { const e = close(ts, i, t, OPEN[t]), s = scripts(ts, e + 1), body = ts.slice(i, e + 1); if (body.includes(',')) no('a pair'); i = s.i; out.push(power(glue(body), s)); continue; }
    if (t === '{') { const [a, j] = argAt(ts, i); if (ts[j] === '^') no('power of a group'); i = j; out.push(...row(a, lvl)); continue; }
    if (/\d/.test(t)) { let j = i; while (j < ts.length && /[\d.]/.test(ts[j])) j++; const s = scripts(ts, j); out.push(power(glue(ts.slice(i, j)), s)); i = s.i; continue; }
    if (/^\\(?:text|mathrm|mathbf|vec|hat|bar)$/.test(t)) { const [a, j] = argAt(ts, i + 1), w = glue(a), s = scripts(ts, j); if (t === '\\text') no('words in a formula'); i = s.i; out.push(power(`${t}{${w}}`, s)); continue; }
    if (/^(?:[a-zA-Z]|\\[a-zA-Z]+)$/.test(t)) {
      if (/^\\(?:begin|end|to|le|ge|ne|approx|in|text|binom|infty)$/.test(t) && t !== '\\infty') no(t);
      let base = t, j = i + 1; // dx, ∂f, ΔH are one symbol
      if (/^(?:d|\\partial|\\Delta)$/.test(t) && j < ts.length && /^(?:[a-zA-Z]|\\[a-z]+)$/.test(ts[j]) && !FNS.has(ts[j])) base = glue([t, ts[j++]]);
      const s = scripts(ts, j);
      if (/^[fgFGH]$/.test(t) && ts[s.i] === '(') { const e = close(ts, s.i, '(', ')'); out.push(slot(base + s.head + s.tail + glue(ts.slice(s.i, e + 1)))); i = e + 1; continue; } // f'(x)
      out.push(power(base, s)); i = s.i; continue;
    }
    no(t);
  }
  return out;
}
const slotsOf = nodes => nodes.flatMap(n => (n.t === 'slot' ? [n] : n.t === 'fix' ? [] : [n.f, n.b && !Array.isArray(n.b) ? n.b : null].filter(Boolean)
  .concat(slotsOf(n.t === 'fn' ? [...(n.e || []), ...n.a] : n.t === 'pow' ? n.e : [...n.a, ...(n.b || [])]))));

// ---------- the value of a built formula ----------
function made(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ h >>> 15, 0x85EBCA6B); return 1.1 + ((h ^ h >>> 13) >>> 0) / 4294967296 * 2.6; }
const round = v => (Number.isFinite(v) ? v.toPrecision(10) : 'x');
function symbol(tex) {
  if (/^\d+(?:\.\d+)?$/.test(tex)) return Number(tex);
  if (tex === '\\pi') return Math.PI; if (tex === 'e') return Math.E;
  const r = tex.match(/^\\sqrt\{?(\d+)\}?$/); if (r) return Math.sqrt(Number(r[1]));
  const p = tex.match(/^(.+)\^\{?(\d)\}?$/); if (p) return symbol(p[1]) ** Number(p[2]);
  return made(tex);
}
function valueOf(nodes, take) {
  let sum = 0, sign = 1, term = null, open = false;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]; let v;
    if (n.t === 'fix') { if (/dots$/.test(n.tex) && n.tex !== '\\cdot') v = made(n.tex); else if (n.tex === '+C') continue; else continue; }
    else if (n.t === 'slot') {
      const x = take();
      if (SIGNS.has(x)) {
        if (term === null && open || /[pm]/.test(x)) return NaN;
        if (term !== null) sum += sign * term; term = null; open = true; sign = x === '-' ? -1 : 1; continue;
      }
      if (OPS.has((x.match(/^\\[a-z]+/) || [])[0])) return sum + sign * (term ?? 1) * made(x + round(valueOf(nodes.slice(i + 1), take))); // acts on all that follows
      v = symbol(x);
    } else if (n.t === 'frac') { const a = valueOf(n.a, take); v = a / valueOf(n.b, take); }
    else if (n.t === 'sqrt') v = Math.sqrt(valueOf(n.a, take));
    else if (n.t === 'pow') { const b = symbol(take()); v = b ** valueOf(n.e, take); }
    else { const f = take(), e = n.e ? valueOf(n.e, take) : 1; v = made(f + '(' + round(valueOf(n.a, take))) ** e; }
    term = (term ?? 1) * v;
  }
  return term === null ? NaN : sum + sign * term;
}
const same = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
const splitEq = nodes => { const i = nodes.findIndex(n => n.t === 'fix' && n.tex === '='); if (i < 0) return [nodes]; const r = nodes.slice(i + 1); if (r.some(n => n.tex === '=')) no('two equals signs'); return [nodes.slice(0, i), r]; };
function valuesOf(nodes, picks) { let k = 0; const take = () => picks[k++]; return splitEq(nodes).map(s => valueOf(s, take)); }

// ---------- drawing it ----------
const gap = on => `\\,\\textcolor{${on ? '#ffd08a' : '#d2d2d0'}}{\\rule[-.08em]{.95em}{.085em}}\\vphantom{0}\\,`;
function draw(nodes, take, deep) {
  let s = ''; const put = x => { s = glue([s, x]); };
  for (const n of nodes) {
    if (n.t === 'slot') put(take()); else if (n.t === 'fix') put(n.tex);
    else if (n.t === 'frac') { const a = draw(n.a, take, true); put(`\\${deep ? '' : 'd'}frac{${a}}{${draw(n.b, take, true)}}`); }
    else if (n.t === 'sqrt') put(`\\sqrt{${draw(n.a, take, deep)}}`);
    else if (n.t === 'pow') { const b = take(); put(`{${b}}^{${draw(n.e, take, true)}}`); }
    else { const f = take(), e = n.e ? `^{${draw(n.e, take, true)}}` : ''; put(`${f}${e}{${draw(n.a, take, deep)}}`); }
  }
  return s;
}

// ---------- the three kinds of answer ----------
const inMath = s => { const m = String(s).match(/^\$([^$]+)\$$/); return m && m[1]; };
const uniq = a => [...new Set(a)];
const picksOf = nodes => slotsOf(nodes).map(n => n.tex);
function cutAt(tex, lvl) { // an indefinite integral keeps its + C; it is not worth two taps each time
  const c = /\+\s*C$/.test(tex), nodes = row(lex(c ? tex.replace(/\+\s*C$/, '') : tex), lvl);
  return c ? [...nodes, { t: 'fix', tex: '+C' }] : nodes;
}
function interval(tex) { // [0, π]: which bracket it is matters most
  const ts = lex(tex), a = ts[0], b = ts.at(-1), c = ts.indexOf(',');
  if (!/^[([]$/.test(a) || !/^[)\]]$/.test(b) || c < 0 || ts.indexOf(',', c + 1) > 0) return null;
  return [slot(a), ...row(ts.slice(1, c), 0), { t: 'fix', tex: ',' }, ...row(ts.slice(c + 1, -1), 0), slot(b)];
}
function formula(card) {
  const tex = inMath(card.answer), wrong = card.wrong.map(inMath), iv = interval(tex);
  if (iv) {
    const want = picksOf(iv);
    return { want, more: ['(', ')', '[', ']', ...wrong.flatMap(w => { try { return picksOf(interval(w || '') || []); } catch { return []; } })], cut: w => { try { return picksOf(interval(w) || []); } catch { return []; } },
      show: take => draw(iv, take), right: p => p.join(' ') === want.join(' ') };
  }
  // A sign that some option has and the answer lacks is part of the question, so it gets a gap of its own.
  const signed = !/^\s*-/.test(tex) && tex !== '0' && wrong.some(w => /^\s*-/.test(w || ''));
  const cut = (s, lvl) => (signed && s === tex ? [slot('+')] : []).concat(cutAt(s, lvl));
  let lvl = 1, nodes = cut(tex, 1); const n = slotsOf(nodes).length;
  if (n > MAX) nodes = cut(tex, lvl = 0); else if (n < MIN) nodes = cut(tex, lvl = 2);
  const want = picksOf(nodes); if (!want.length || want.length > MAX) no('length');
  const goal = valuesOf(nodes, want), pieces = s => { try { return s ? picksOf(cutAt(s, lvl)) : []; } catch { return []; } };
  const dees = want.some(x => /^d[a-z]$/.test(x)), sorted = a => [...a].sort().join(' ');
  const right = p => { if (dees && sorted(p) !== sorted(want)) return false; // dy/dy times dy/dx is true, but it is not the chain rule
    const v = valuesOf(nodes, p); return v.length === 1 ? same(v[0], goal[0]) : same(Math.abs(v[0] - v[1]), Math.abs(goal[0] - goal[1])); };
  return { want, more: [...(want.includes('+') ? ['-'] : want.includes('-') ? ['+'] : []), ...wrong.flatMap(pieces)], cut: pieces, show: take => draw(nodes, take), right };
}
const ION = /[A-Z][a-z]?|[₀-₉]+|[⁰¹²³⁴-⁹]*[⁺⁻]|[()]/g;
const ionBits = s => { const b = String(s).match(ION) || []; return b.join('') === s ? b : null; };
function plain(card) { // a chemical formula, or words
  const chem = /[₀-₉⁺⁻]/.test(card.answer) && ionBits(card.answer), bits = s => (/\$/.test(s) ? [] : chem ? ionBits(s) || [] : s.split(/\s+/));
  const want = bits(card.answer), sep = chem ? '' : ' '; if (want.length > MAX) no('length');
  return { want, more: card.wrong.flatMap(bits), cut: bits, words: !chem, sep, right: p => p.join(sep) === want.join(sep) };
}

const mix = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// card's answer as something to build. deck: other cards, whose answers fill the tray when the card's own wrong options are few.
export function buildOf(card, deck = [], rnd = Math.random) {
  if (/^Which\b/i.test(card.front)) return null; // it asks about the options themselves
  try {
    const math = !!inMath(card.answer); if (!math && /\$/.test(card.answer)) return null;
    const k = math ? formula(card) : plain(card), want = k.want;
    if (!want.length || !k.right(want)) return null;
    const own = uniq(want), extra = [], room = own.length > 6 ? 3 : Math.max(3, 8 - own.length);
    const add = list => { for (const x of list) if (extra.length < room && !own.includes(x) && !extra.includes(x)) extra.push(x); };
    add(math && !k.words ? k.more : mix(uniq(k.more), rnd));
    if (extra.length < room) add(mix(uniq(deck.filter(c => c.id !== card.id && c.set === card.set && c.course === card.course && !!inMath(c.answer) === math)
      .flatMap(c => k.cut(math ? inMath(c.answer) : c.answer))), rnd));
    if (extra.length < 2) return null;
    const face = x => (math ? `$${x}$` : x);
    return {
      slots: want.length, tiles: mix([...own, ...extra], rnd).map(v => ({ v, face: face(v) })), want, right: p => p.length === want.length && k.right(p), words: !!k.words,
      // the line so far; the next gap is marked
      text: p => { let i = 0; return math ? `$${k.show(() => (i < p.length ? p[i++] : gap(i++ === p.length)))}$` : null; },
      sep: k.sep || '',
    };
  } catch { return null; }
}
// Seconds to build it: time to look over the tray once, then a tap at a time.
export const buildSeconds = slots => 6 + 1.8 * slots;
