const test = require('node:test');
const assert = require('node:assert/strict');
const { TicketClient } = require('../src/client');

test('only configured IDs can use bot admin commands', () => {
  const client = new TicketClient();
  client.ownerUserId = '111111111111111111';
  client.adminUserIds = new Set(['222222222222222222']);

  assert.equal(client.isAdminUser({ id: client.ownerUserId }), true);
  assert.equal(client.isAdminUser({ id: '222222222222222222' }), true);
  assert.equal(client.isAdminUser({ id: '333333333333333333' }), false);
});

test('the configured owner can use staff functions without server roles', () => {
  const client = new TicketClient();
  client.ownerUserId = '111111111111111111';
  const owner = { id: client.ownerUserId };

  assert.equal(client.isOwner(owner), true);
  assert.equal(client.isStaff(owner), true);
  assert.equal(client.isAnyStaff(owner), true);
});

test('Discord Administrator permission alone does not grant bot admin allowlist access', () => {
  const client = new TicketClient();
  client.ownerUserId = '111111111111111111';
  client.adminUserIds = new Set();
  const admin = { id: '333333333333333333' };

  assert.equal(client.isAdminUser(admin), false);
});
