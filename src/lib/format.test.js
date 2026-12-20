// Checks for the pure helpers in format.js. Built-in Node test runner, nothing to install: `npm test` (node --test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { setZone, formatDateOnly, hourOfDay } from './format.js';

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

test('hourOfDay reads the hour on the company clock, not the computer clock', () => {
  setZone('America/Chicago');
  assert.equal(hourOfDay('2026-12-20T16:30:00Z'), 10.5); // 10:30 Central
  assert.equal(hourOfDay('2026-12-20T06:00:00Z'), 0); // midnight is 0, never 24
  setZone('Asia/Kolkata');
  assert.equal(hourOfDay('2026-12-20T04:00:00Z'), 9.5);
  assert.equal(hourOfDay('not a time'), null);
  setZone('UTC');
});
