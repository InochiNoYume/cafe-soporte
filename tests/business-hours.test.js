const test = require('node:test');
const assert = require('node:assert/strict');
const { businessMinutesBetween } = require('../src/utils/businessHours');

const schedule = {
  enabled: true,
  timezone: 'America/Santiago',
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00',
};

test('counts only overlapping weekday business time', () => {
  // Monday 08:00 to 19:00 local time.
  const start = Date.parse('2026-12-21T11:00:00Z');
  const end = Date.parse('2026-12-21T22:00:00Z');
  assert.equal(businessMinutesBetween(start, end, schedule), 540);
});

test('excludes weekends and crosses local midnight correctly', () => {
  // Friday 17:00 to Monday 10:00 local time: 1h Friday + 1h Monday.
  const start = Date.parse('2026-12-18T20:00:00Z');
  const end = Date.parse('2026-12-21T13:00:00Z');
  assert.equal(businessMinutesBetween(start, end, schedule), 120);
});

test('disabled schedule counts elapsed calendar minutes', () => {
  assert.equal(businessMinutesBetween(0, 3_600_000, { enabled: false }), 60);
});

test('returns zero for reversed or invalid intervals', () => {
  assert.equal(businessMinutesBetween(100, 50, schedule), 0);
  assert.equal(businessMinutesBetween('bad', 50, schedule), 0);
});

test('rejects invalid timezone and clock configuration', () => {
  assert.throws(() => businessMinutesBetween(0, 60_000, { ...schedule, timezone: 'Not/AZone' }));
  assert.throws(() => businessMinutesBetween(0, 60_000, { ...schedule, start: '9am' }));
});
