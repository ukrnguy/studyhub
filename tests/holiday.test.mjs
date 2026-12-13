// Holiday mood: the season window, the countdown words and the switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inSeason, holidayOn, daysToChristmas, countdownText, holidayLine } from '../public/holiday.js';

const at = (iso, hour = 12) => Date.parse(`${iso}T${String(hour + 6).padStart(2, '0')}:00:00Z`);   // noon in Edmonton

test('auto season runs Dec 1 to Jan 6 in Edmonton time', () => {
  assert.equal(inSeason(at('2026-11-30')), false);
  assert.equal(inSeason(at('2026-12-01')), true);
  assert.equal(inSeason(at('2027-01-06')), true);
  assert.equal(inSeason(at('2027-01-07')), false);
  // 23:30 on Nov 30 in Edmonton is already Dec 1 in UTC: still out of season
  assert.equal(inSeason(Date.parse('2026-12-01T05:30:00Z')), false);
});

test('the switch overrides the season', () => {
  assert.equal(holidayOn(at('2026-07-01'), 'on'), true);
  assert.equal(holidayOn(at('2026-12-20'), 'off'), false);
  assert.equal(holidayOn(at('2026-12-20'), 'auto'), true);
});

test('countdown words', () => {
  assert.equal(daysToChristmas(at('2026-12-13')), 12);
  assert.equal(countdownText(at('2026-12-13')), '12 days to Christmas');
  assert.equal(countdownText(at('2026-12-24')), 'Christmas Eve');
  assert.equal(countdownText(at('2026-12-25')), 'Merry Christmas');
  assert.equal(countdownText(at('2026-12-27')), '');
  assert.equal(countdownText(at('2027-01-01')), 'Happy New Year');
  assert.match(holidayLine(at('2026-12-13')), /^12 days to Christmas\./);
});
