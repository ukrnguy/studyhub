import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validCard, parseDeck, mergeDeck, cardId, buildDeck } from '../scripts/deck.mjs';

const line = (o = {}) => ['MATH 100', 'trig', 'd/dx sin x', 'cos x', '−cos x', 'sin x', '−sin x', 'basic rule', '2026-11-01'].map((v, i) => Object.values(o)[0] !== undefined && o[i] !== undefined ? o[i] : v).join(' | ');
const withField = (i, v) => { const f = line().split(' | '); f[i] = v; return f.join(' | '); };
const TODAY = '2026-12-01';

test('valid line parses to a Card', () => {
  const [c] = parseDeck('HEADER\n' + line(), TODAY);
  assert.deepEqual(c, { id: cardId('MATH 100', 'd/dx sin x'), course: 'MATH 100', set: 'trig', front: 'd/dx sin x', answer: 'cos x', wrong: ['−cos x', 'sin x', '−sin x'], why: 'basic rule' });
  assert.match(c.id, /^dk-math100-[0-9a-z]+$/);
});
test('first line is always skipped as header', () => {
  assert.equal(parseDeck(line(), TODAY).length, 0);
});
test('answer equal to a wrong is skipped', () => {
  assert.equal(parseDeck('H\n' + withField(4, 'cos x'), TODAY).length, 0);
});
test('8 fields skipped', () => {
  assert.equal(parseDeck('H\n' + line().split(' | ').slice(0, 8).join(' | '), TODAY).length, 0);
});
test('taught after today skipped; on today kept; bad date skipped', () => {
  assert.equal(parseDeck('H\n' + withField(8, '2026-12-02'), TODAY).length, 0);
  assert.equal(parseDeck('H\n' + withField(8, '2026-12-01'), TODAY).length, 1);
  assert.equal(parseDeck('H\n' + withField(8, '12/01/2026'), TODAY).length, 0);
});
test('unknown course, empty fields, duplicate wrongs skipped', () => {
  assert.equal(parseDeck('H\n' + withField(0, 'math100'), TODAY).length, 0);
  assert.equal(parseDeck('H\n' + withField(3, ' '), TODAY).length, 0);
  assert.equal(parseDeck('H\n' + withField(5, '−cos x'), TODAY).length, 0);
  assert.equal(parseDeck('H\n' + withField(6, ''), TODAY).length, 0);
});
test('extra fields: last is TAUGHT, middle joined as WHY', () => {
  const l = line().split(' | '); l.splice(8, 0, 'and more');
  const [c] = parseDeck('H\n' + l.join(' | '), TODAY);
  assert.equal(c.why, 'basic rule, and more');
});
test('mergeDeck keeps the seed card when a FRONT repeats', () => {
  const seed = [{ id: cardId('MATH 100', 'd/dx sin x'), course: 'MATH 100', set: 'trig', front: 'd/dx sin x', answer: 'SEED', wrong: ['a', 'b', 'c'], why: 'w' }];
  const extra = parseDeck('H\n' + line(), TODAY);
  const m = mergeDeck(seed, extra);
  assert.equal(m.length, 1); assert.equal(m[0].answer, 'SEED');
});
test('buildDeck assigns ids to seed and dedupes against todoist', () => {
  const seedJson = JSON.stringify([{ course: 'MATH 100', set: 'trig', front: 'd/dx sin x', answer: 'cos x', wrong: ['a', 'b', 'c'], why: 'w' }]);
  const d = buildDeck(seedJson, 'H\n' + line() + '\n' + withField(2, 'd/dx cos x'), TODAY);
  assert.equal(d.length, 2); assert.equal(d[0].id, cardId('MATH 100', 'd/dx sin x'));
  assert.equal(buildDeck(seedJson, '', TODAY).length, 1);
  assert.equal(buildDeck(seedJson, null, TODAY).length, 1);
});

test('every seed card passes the Todoist validation, ids unique', () => {
  const seed = JSON.parse(readFileSync(new URL('../config/deck-seed.json', import.meta.url), 'utf8'));
  assert.ok(seed.length >= 60);
  for (const c of seed) {
    assert.ok(validCard(c), `invalid seed card: ${c.front}`);
    assert.ok(!('id' in c));
    assert.ok(![c.set, c.course].some((s) => s.includes('|')));
  }
  const ids = buildDeck(JSON.stringify(seed), '', '2026-12-01').map((c) => c.id);
  assert.equal(new Set(ids).size, seed.length, 'duplicate seed id');
});
