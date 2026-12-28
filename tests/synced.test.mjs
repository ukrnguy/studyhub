import test from 'node:test';
import assert from 'node:assert/strict';
import { lastSync, when } from '../public/render.js';

const grades = { updatedAt: '2026-12-28T00:43:40Z' }, status = { updatedAt: '2026-12-28T05:46:10Z' };

test('Today shows the latest sync, not the last grades update', () => {
  assert.equal(lastSync('home', { data: { grades, status } }), when(status.updatedAt));
});
test('Today falls back to the grades time until the sync status has loaded', () => {
  assert.equal(lastSync('home', { data: { grades } }), when(grades.updatedAt));
  assert.equal(lastSync('home', { data: {} }), 'never');
});
test('the other tabs keep the time of the data they show', () => {
  const data = { grades, status, week: { updatedAt: '2026-12-28T04:46:10Z' }, health: { updatedAt: '2026-12-28T03:46:10Z' } };
  assert.equal(lastSync('grades', { data }), when(grades.updatedAt));
  assert.equal(lastSync('progress', { data }), when(grades.updatedAt));
  assert.equal(lastSync('week', { data }), when(data.week.updatedAt));
  assert.equal(lastSync('body', { data }), when(data.health.updatedAt));
});
