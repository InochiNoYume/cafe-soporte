'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { transitionTicket, TicketDomainError } = require('../src/domain/ticketState');

const owner = '12345678901234567';
const other = '22345678901234567';
const base = () => ({ channel_id: '33345678901234567', status: 'open', claimed_by: null, claimed_at: null, closed_by: null, closed_at: null, close_reason: null, locked: 0, priority: 'medium', type: 'support', last_activity: 100 });

test('claim assigns the actor and timestamp without mutating the input', () => {
  const original = base();
  const result = transitionTicket(original, 'claim', { actorId: owner, now: 500 });
  assert.equal(result.claimed_by, owner);
  assert.equal(result.claimed_at, 500);
  assert.equal(original.claimed_by, null);
});

test('claim rejects a second claimant', () => {
  assert.throws(() => transitionTicket({ ...base(), claimed_by: owner }, 'claim', { actorId: other }), { code: 'ALREADY_CLAIMED' });
});

test('release is limited to the assignee unless a manager override is supplied', () => {
  const ticket = { ...base(), claimed_by: owner, claimed_at: 200 };
  assert.throws(() => transitionTicket(ticket, 'release', { actorId: other }), { code: 'NOT_OWNER' });
  assert.equal(transitionTicket(ticket, 'release', { actorId: other, canManage: true }).claimed_by, null);
});

test('transfer requires an open claimed ticket and a valid assignee', () => {
  const ticket = { ...base(), claimed_by: owner };
  assert.equal(transitionTicket(ticket, 'transfer', { actorId: owner, assigneeId: other, now: 700 }).claimed_by, other);
  assert.throws(() => transitionTicket(base(), 'transfer', { actorId: owner, assigneeId: other }), { code: 'NOT_CLAIMED' });
});

test('close and reopen preserve a reversible lifecycle', () => {
  const closed = transitionTicket(base(), 'close', { actorId: owner, reason: 'Resuelto', now: 800 });
  assert.equal(closed.status, 'closed');
  assert.equal(closed.closed_by, owner);
  const reopened = transitionTicket(closed, 'reopen', { actorId: owner, now: 900 });
  assert.equal(reopened.status, 'open');
  assert.equal(reopened.closed_at, null);
  assert.equal(reopened.last_activity, 900);
});

test('lock, unlock, priority and type enforce valid values', () => {
  const locked = transitionTicket(base(), 'lock');
  assert.equal(locked.locked, 1);
  assert.equal(transitionTicket(locked, 'unlock').locked, 0);
  assert.equal(transitionTicket(base(), 'setPriority', { priority: 'urgent' }).priority, 'urgent');
  assert.throws(() => transitionTicket(base(), 'setPriority', { priority: 'critical' }), { code: 'INVALID_PRIORITY' });
  assert.equal(transitionTicket(base(), 'setType', { type: 'report' }).type, 'report');
});

test('invalid actor and malformed ticket fail with domain errors', () => {
  assert.throws(() => transitionTicket(base(), 'claim', { actorId: 'abc' }), TicketDomainError);
  assert.throws(() => transitionTicket(null, 'close', { actorId: owner }), { code: 'INVALID_TICKET' });
});