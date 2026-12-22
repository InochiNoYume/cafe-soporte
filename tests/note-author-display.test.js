const test = require('node:test');
const assert = require('node:assert/strict');
const { getNoteAuthorName } = require('../src/commands/note');

test('internal note author resolves to the server display name', async () => {
  const member = { displayName: 'Café Staff', user: { username: 'staff-user' } };
  const guild = {
    members: {
      cache: new Map([['staff-id', member]]),
      fetch: async () => { throw new Error('cache should be enough'); },
    },
  };
  const name = await getNoteAuthorName(guild, {}, 'staff-id');
  assert.equal(name, 'Café Staff');
});

test('internal note author falls back to global name when no longer in the server', async () => {
  const guild = {
    members: {
      cache: new Map(),
      fetch: async () => { throw new Error('member left'); },
    },
  };
  const client = {
    users: { fetch: async () => ({ globalName: 'Former Staff', username: 'former-staff' }) },
  };
  const name = await getNoteAuthorName(guild, client, 'staff-id');
  assert.equal(name, 'Former Staff');
});

test('internal note author uses a safe fallback if the account cannot be resolved', async () => {
  const guild = {
    members: {
      cache: new Map(),
      fetch: async () => { throw new Error('not found'); },
    },
  };
  const client = { users: { fetch: async () => { throw new Error('not found'); } } };
  const name = await getNoteAuthorName(guild, client, 'staff-id');
  assert.equal(name, 'Miembro no disponible');
});


test('adding internal notes is restricted to open tickets', () => {
  const { canAddNote } = require('../src/commands/note');
  assert.equal(canAddNote({ status: 'closed' }), false);
  assert.equal(canAddNote({ status: 'open' }), true);
});
