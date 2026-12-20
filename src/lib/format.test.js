// Checks for the pure helpers in format.js. Built-in Node test runner, nothing to install: `npm test` (node --test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { setZone, formatDateOnly } from './format.js';

test('a date-only value is that calendar day in every company zone', () => {
  for (const zone of ['America/Chicago', 'America/Los_Angeles', 'Pacific/Honolulu', 'UTC', 'Asia/Kolkata', 'Pacific/Auckland', 'Pacific/Kiritimati']) {
    setZone(zone);
    assert.equal(formatDateOnly('2026-12-20'), 'Sun, Dec 20', zone);
  }
  setZone('UTC');
});

test('formatDateOnly keeps the dash for a missing day and still formats a full timestamp', () => {
  assert.equal(formatDateOnly(''), '-');
  assert.equal(formatDateOnly(null), '-');
  setZone('America/Chicago');
  assert.equal(formatDateOnly('2026-12-20T03:00:00Z'), 'Sat, Dec 19'); // an instant is still shown on the company clock
  setZone('UTC');
});
