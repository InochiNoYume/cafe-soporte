const test = require('node:test');
const assert = require('node:assert/strict');
const { getChileWeekStart } = require('../src/database');
const { EVENT_LABELS } = require('../src/utils/ticketLogs');

test('staff weekly period starts Monday at 00:00 in Chile summer time', () => {
  const now = Date.parse('2026-12-22T12:00:00.000Z');
  assert.equal(getChileWeekStart(now), Date.parse('2026-12-21T03:00:00.000Z'));
});

test('staff weekly period starts Monday at 00:00 in Chile winter time', () => {
  const now = Date.parse('2026-06-17T12:00:00.000Z');
  assert.equal(getChileWeekStart(now), Date.parse('2026-06-15T04:00:00.000Z'));
});

test('ticket activity log labels cover the staff and lifecycle actions', () => {
  for (const action of [
    'opened', 'claimed', 'unclaimed', 'transferred', 'priority',
    'locked', 'unlocked', 'moved', 'participant_added',
    'participant_removed', 'reopened', 'note_added', 'rated', 'deleted',
    'renamed', 'auto_close_paused', 'auto_close_resumed',
  ]) {
    assert.equal(typeof EVENT_LABELS[action], 'string', `missing log label for ${action}`);
  }
});
