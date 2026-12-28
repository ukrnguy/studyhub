import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOf } from '../public/ascent/tiles.js';

const seed = JSON.parse(readFileSync(new URL('../config/deck-seed.json', import.meta.url))).map((c, i) => ({ ...c, id: `s${i}` }));
const of = (answer, wrong = ['$x$', '$2$', '$y$'], front = 'Q') => buildOf({ id: 'q', set: 's', course: 'MATH 101', front, answer, wrong }, seed);
const card = front => buildOf(seed.find(c => c.front === front), seed);

test('nearly every seed card can be built, from its own pieces, and only a right line passes', () => {
  const none = [];
  for (const c of seed) {
    const b = buildOf(c, seed); if (!b) { none.push(c.answer); continue; }
    const have = new Set(b.tiles.map(t => t.v));
    assert.equal(have.size, b.tiles.length); assert.ok(b.want.every(v => have.has(v)), c.answer);
    assert.ok(b.right(b.want), c.answer); assert.ok(b.tiles.length >= 6 && b.tiles.length <= 11, `${c.answer}: ${b.tiles.length}`);
    assert.ok(!b.right(b.want.slice(0, -1)), c.answer);
    const other = b.tiles.find(t => !b.want.includes(t.v)).v;
    assert.ok(!b.right([...b.want.slice(0, -1), other]), `${c.answer} with ${other} at the end`);
  }
  assert.equal(none.length, 3, none.join(' ; ')); // two "Which ..." questions and one answer in words and symbols
});

test('the order of factors and terms does not matter, signs do', () => {
  const p = card('Product rule: $(fg)^\\prime=$');
  assert.ok(p.right(['f', "g'", '+', 'g', "f'"])); assert.ok(!p.right(["f'", "g'", '+', 'f', 'g'])); assert.ok(!p.right(["f'", 'g', '-', 'f', "g'"]));
  const q = card('Quotient rule: $\\left(\\tfrac fg\\right)^\\prime=$');
  assert.ok(q.right(['g', "f'", '-', 'f', "g'", 'g^2'])); assert.ok(!q.right(['f', "g'", '-', "f'", 'g', 'g^2']));
  const r = card('Pythagorean theorem for a right triangle with legs $a,b$ and hypotenuse $c$');
  assert.ok(r.right(['c^2', '-', 'a^2', 'b^2'])); assert.ok(!r.right(['c^2', '+', 'a^2', 'b^2']));
});

test('equal numbers count; a cancelled chain rule does not', () => {
  const b = of('$\\dfrac12$', ['$\\dfrac24$', '$3$', '$4$']); assert.ok(b.right(['2', '4'])); assert.ok(!b.right(['2', '1']));
  const c = card('Chain rule, Leibniz form: $\\dfrac{dy}{dx}=$'); assert.ok(c.right(['du', 'dx', 'dy', 'du'])); assert.ok(!c.right(['dy', 'dy', 'dy', 'dx']));
});

test('a sign that only the wrong options have still gets a gap', () => {
  const b = card('Derivative: $\\sin x$'); assert.deepEqual(b.want, ['+', '\\cos', 'x']); assert.ok(!b.right(['-', '\\cos', 'x']));
});

test('intervals, ions and words keep their order', () => {
  const i = card('Range of $\\arccos x$:'); assert.deepEqual(i.want, ['[', '0', '\\pi', ']']); assert.ok(!i.right(['(', '0', '\\pi', ')']));
  const n = card('dichromate'); assert.deepEqual(n.want, ['Cr', '₂', 'O', '₇', '²⁻']); assert.ok(!n.right(['O', '₇', 'Cr', '₂', '²⁻']));
  assert.ok(!card('$f\'(c)=0$ and $f\'\'(c)>0$ means').right(['minimum', 'local']));
});

test('physics-style formulas can be built, and what cannot be read keeps its options', () => {
  for (const a of ['$v_0+at$', '$\\dfrac{1}{2}mv^2$', '$m\\vec{a}$', '$\\Delta H-T\\Delta S$', '$\\dfrac{G m_1 m_2}{r^2}$', '$-kx$', '$6.02\\times10^{23}$']) assert.ok(of(a), a);
  for (const a of ['$a/b$', '$x\\ge2$', '$9.8\\ \\text{m/s}^2$', 'about $2$']) assert.equal(of(a), null, a);
});
