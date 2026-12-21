const test = require('node:test');
const assert = require('node:assert/strict');
const {
  applyClaimPermissions,
  applyUnclaimPermissions,
} = require('../src/utils/ticketActions');

function setup() {
  const calls = [];
  const deleted = [];
  const roleIds = ['support-role', 'moderator-role'];
  const channel = {
    guild: { roles: { cache: new Map(roleIds.map(id => [id, { id }])) } },
    permissionOverwrites: {
      cache: new Map([
        ['staff-member', {
          allow: { toArray: () => ['ViewChannel', 'SendMessages'] },
          deny: { toArray: () => [] },
        }],
      ]),
      edit: async (id, permissions) => {
        calls.push({ id, permissions });
        return true;
      },
      delete: async id => {
        deleted.push(id);
        return true;
      },
    },
  };
  const client = {
    config: { rolesWhoHaveAccessToTheTickets: roleIds },
    ticketTypeOf: () => null,
  };
  const ticket = { channel_id: 'ticket-channel', type: 'support', claimed_by: 'staff-member' };
  return { channel, client, ticket, calls, deleted };
}

test('claim hides the channel from staff roles and grants conversation access to the assignee', async () => {
  const { channel, client, ticket, calls } = setup();

  await applyClaimPermissions(client, channel, ticket, 'staff-member');

  assert.deepEqual(calls, [
    {
      id: 'support-role',
      permissions: {
        ViewChannel: false,
        SendMessages: false,
        SendMessagesInThreads: false,
        CreatePublicThreads: false,
        CreatePrivateThreads: false,
      },
    },
    {
      id: 'moderator-role',
      permissions: {
        ViewChannel: false,
        SendMessages: false,
        SendMessagesInThreads: false,
        CreatePublicThreads: false,
        CreatePrivateThreads: false,
      },
    },
    {
      id: 'staff-member',
      permissions: {
        ViewChannel: true,
        SendMessages: true,
        SendMessagesInThreads: true,
        ReadMessageHistory: true,
        AttachFiles: true,
        EmbedLinks: true,
      },
    },
  ]);
});

test('release restores staff visibility as read-only and removes the assignee override', async () => {
  const { channel, client, ticket, calls, deleted } = setup();

  await applyUnclaimPermissions(client, channel, ticket);

  assert.deepEqual(calls, [
    {
      id: 'support-role',
      permissions: { ViewChannel: true, SendMessages: false, SendMessagesInThreads: false, ReadMessageHistory: true },
    },
    {
      id: 'moderator-role',
      permissions: { ViewChannel: true, SendMessages: false, SendMessagesInThreads: false, ReadMessageHistory: true },
    },
  ]);
  assert.deepEqual(deleted, ['staff-member']);
});
