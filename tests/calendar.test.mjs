import test from 'node:test';
import assert from 'node:assert/strict';
import { calDate, hm } from '../scripts/plan.mjs';

const at = (tzid, month, extra = {}) => ({ year: 2027, month, day: 8, hour: 9, minute: 30, second: 0, isDate: false, zone: { tzid }, toJSDate: () => new Date(0), ...extra });

test('a repeating Edmonton class keeps its wall-clock time in winter and in summer', () => {
  assert.equal(calDate(at('America/Edmonton', 1)).toISOString(), '2027-01-08T15:30:00.000Z');
  assert.equal(calDate(at('America/Edmonton', 7)).toISOString(), '2027-07-08T15:30:00.000Z');
  assert.equal(hm(calDate(at('America/Edmonton', 1))), '09:30');
});

test('other zones and all-day events are read as before', () => {
  assert.equal(calDate(at('UTC', 1)).getTime(), 0);
  assert.equal(calDate(at('America/Edmonton', 1, { isDate: true })).getTime(), 0);
});
