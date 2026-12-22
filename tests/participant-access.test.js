/**
 * Close, lock and reopen apply to every non-staff participant, not only to the
 * ticket creator: users added with /add used to keep reading (and writing in)
 * a closed or locked ticket.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { OverwriteType } = require('discord.js');

const { editParticipantAccess, restoreOverwrites } = require('../src/utils/ticketActions');

function setup() {
  const edits = new Map();
  const overwrites = new Map([
    ['everyone', { id: 'everyone', type: OverwriteType.Role }],
    ['staffRole', { id: 'staffRole', type: OverwriteType.Role }],
    ['creator', { id: 'creator', type: OverwriteType.Member }],
    ['guest', { id: 'guest', type: OverwriteType.Member }],
    ['helper', { id: 'helper', type: OverwriteType.Member }],
    ['bot', { id: 'bot', type: OverwriteType.Member }],
  ]);
  const members = {
    guest:  { roles: ['member'] },
    helper: { roles: ['staffRole'] },
  };

  const channel = {
    guild: {
      members: {
        fetch: async (id) => ({
          permissions: { has: () => false },
          roles: { cache: new Set(members[id]?.roles ?? []) },
        }),
      },
    },
    permissionOverwrites: {
      cache: overwrites,
      edit: async (id, perms) => { edits.set(id, perms); },
    },
  };
  const client = {
    user: { id: 'bot' },
    logger: { warn() {} },
    ticketTypeOf: () => null,
    isStaff: (member) => member.roles.cache.has('staffRole'),
  };
  return { channel, client, edits };
}

test('the creator and /add-ed non-staff users are changed; staff, roles and the bot are not', async () => {
  const { channel, client, edits } = setup();
  const perms = { ViewChannel: false, SendMessages: false, SendMessagesInThreads: false };

  await editParticipantAccess(client, channel, { creator_id: 'creator', type: 'support' }, perms);

  assert.deepEqual([...edits.keys()].sort(), ['creator', 'guest']);
  assert.deepEqual(edits.get('guest'), perms);
});

test('the creator is changed even without an existing overwrite', async () => {
  const { channel, client, edits } = setup();
  channel.permissionOverwrites.cache.delete('creator');

  await editParticipantAccess(client, channel, { creator_id: 'creator', type: 'support' }, { SendMessages: true });

  assert.equal(edits.has('creator'), true);
});


test('a failed lock or unlock database write can restore exact participant overwrites', async () => {
  const edits = [];
  const deleted = [];
  const channel = {
    permissionOverwrites: {
      edit: async (id, perms) => { edits.push({ id, perms }); },
      delete: async id => { deleted.push(id); },
    },
  };
  const snapshots = [
    { id: 'creator', allow: ['ViewChannel', 'ReadMessageHistory'], deny: ['SendMessages'] },
    { id: 'guest', allow: ['ViewChannel'], deny: ['SendMessages', 'AttachFiles'] },
    { id: 'new-user', allow: null, deny: null },
  ];

  await restoreOverwrites(channel, snapshots);

  assert.deepEqual(edits.sort((a, b) => a.id.localeCompare(b.id)), [
    { id: 'creator', perms: { allow: ['ViewChannel', 'ReadMessageHistory'], deny: ['SendMessages'] } },
    { id: 'guest', perms: { allow: ['ViewChannel'], deny: ['SendMessages', 'AttachFiles'] } },
  ]);
  assert.deepEqual(deleted, ['new-user']);
});


test('permission rollback starts independent Discord edits concurrently', async () => {
  let active = 0;
  let maxActive = 0;
  const channel = {
    permissionOverwrites: {
      edit: async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise(resolve => setImmediate(resolve));
        active--;
      },
      delete: async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise(resolve => setImmediate(resolve));
        active--;
      },
    },
  };
  await restoreOverwrites(channel, [
    { id: 'one', allow: ['ViewChannel'], deny: [] },
    { id: 'two', allow: ['ViewChannel'], deny: [] },
    { id: 'three', allow: null, deny: null },
  ]);
  assert.ok(maxActive > 1, 'rollback should not serialize independent REST operations');
});

test('participant permission updates run concurrently instead of waiting per member', async () => {
  let active = 0;
  let maxActive = 0;
  const channel = {
    guild: {
      members: {
        fetch: async () => ({ roles: { cache: new Set() } }),
      },
    },
    permissionOverwrites: {
      cache: new Map([
        ['creator', { id: 'creator', type: OverwriteType.Member }],
        ['guest-a', { id: 'guest-a', type: OverwriteType.Member }],
        ['guest-b', { id: 'guest-b', type: OverwriteType.Member }],
      ]),
      edit: async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise(resolve => setImmediate(resolve));
        active--;
      },
    },
  };
  const client = {
    user: { id: 'bot' },
    ticketTypeOf: () => null,
    isStaff: () => false,
    logger: { warn() {} },
  };

  await editParticipantAccess(client, channel, { creator_id: 'creator', type: 'support' }, { SendMessages: false });
  assert.ok(maxActive > 1, 'participant permission edits should run concurrently');
});
