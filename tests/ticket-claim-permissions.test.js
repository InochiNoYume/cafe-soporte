const test = require('node:test');
const assert = require('node:assert/strict');
const { OverwriteType } = require('discord.js');
const {
  applyClaimPermissions,
  applyUnclaimPermissions,
  reconcileClosedTicketAccess,
} = require('../src/utils/ticketActions');

function setup() {
  const calls = [];
  const deleted = [];
  const roleIds = ['support-role', 'moderator-role', 'supervisor-role'];
  const channel = {
    guild: {
      roles: { cache: new Map(roleIds.map(id => [id, { id }])) },
      members: { fetch: async id => ({ id, roles: { cache: new Set(id === 'supervisor-member' ? ['supervisor-role'] : []) } }) },
    },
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
    user: { id: 'bot' },
    config: { rolesWhoHaveAccessToTheTickets: roleIds },
    supervisorRoleIds: new Set(['supervisor-role']),
    ownerUserId: '',
    adminUserIds: new Set(),
    isSupervisor: member => member.roles.cache.has('supervisor-role'),
    isStaff: member => member.roles.cache.has('supervisor-role') || member.roles.cache.has('support-role') || member.roles.cache.has('moderator-role'),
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
      id: 'supervisor-role',
      permissions: { ViewChannel: true, ReadMessageHistory: true, SendMessages: true, SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true },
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
    {
      id: 'supervisor-role',
      permissions: { ViewChannel: true, ReadMessageHistory: true, SendMessages: true, SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true },
    },
  ]);
  assert.deepEqual(deleted, ['staff-member']);
});


test('supervisors keep access when a ticket is claimed', async () => {
  const { channel, client, ticket, calls } = setup();
  channel.permissionOverwrites.cache.set('supervisor-member', {
    id: 'supervisor-member',
    type: OverwriteType.Member,
    allow: { toArray: () => ['ViewChannel', 'SendMessages'] },
    deny: { toArray: () => [] },
  });

  await applyClaimPermissions(client, channel, ticket, 'staff-member');

  assert.equal(calls.some(call => call.id === 'supervisor-role' && call.permissions.ViewChannel === true), true);
  assert.equal(calls.some(call => call.id === 'supervisor-member' && call.permissions.ViewChannel === true), true);
});


test('configured ADMIN keeps ticket access while ordinary staff are hidden', async () => {
  const { channel, client, ticket, calls } = setup();
  client.adminUserIds = new Set(['admin-member']);
  channel.guild.members.fetch = async id => ({ id, roles: { cache: new Set() } });
  channel.permissionOverwrites.cache.set('admin-member', {
    id: 'admin-member', type: OverwriteType.Member,
    allow: { toArray: () => [] }, deny: { toArray: () => ['ViewChannel'] },
  });
  client.isAdminUser = member => client.adminUserIds.has(member.id);

  await applyClaimPermissions(client, channel, ticket, 'staff-member');

  assert.equal(calls.some(call => call.id === 'admin-member' && call.permissions.ViewChannel === true), true);
  assert.equal(calls.some(call => call.id === 'admin-member' && call.permissions.ViewChannel === false), false);
});


test('closed legacy tickets regain supervisor OWNERBOT and ADMIN access', async () => {
  const { channel, client, ticket, calls } = setup();
  ticket.status = 'closed';
  client.ownerUserId = 'owner-member';
  client.adminUserIds = new Set(['admin-member']);
  client.isAdminUser = member => client.adminUserIds.has(member.id);
  for (const id of ['supervisor-member', 'admin-member', 'owner-member']) {
    channel.permissionOverwrites.cache.set(id, {
      id, type: OverwriteType.Member,
      allow: { toArray: () => [] }, deny: { toArray: () => ['ViewChannel'] },
    });
  }

  await reconcileClosedTicketAccess(client, channel, ticket);

  for (const id of ['supervisor-role', 'supervisor-member', 'admin-member', 'owner-member']) {
    assert.equal(calls.some(call => call.id === id && call.permissions.ViewChannel === true), true, `${id} did not regain access`);
  }
});


test('claim explicitly hides other staff members with direct ViewChannel overwrites', async () => {
  const { channel, client, ticket, calls } = setup();
  channel.guild.members.fetch = async id => ({
    id,
    roles: { cache: new Set(id === 'other-staff' ? ['support-role'] : []) },
  });
  channel.guild.members.cache = new Map();
  channel.guild.members.cache.set('other-staff', {
    id: 'other-staff',
    roles: { cache: new Set(['support-role']) },
  });
  channel.permissionOverwrites.cache.set('other-staff', {
    id: 'other-staff',
    type: OverwriteType.Member,
    allow: { toArray: () => ['ViewChannel', 'SendMessages'] },
    deny: { toArray: () => [] },
  });

  await applyClaimPermissions(client, channel, ticket, 'staff-member');

  assert.equal(
    calls.some(call => call.id === 'other-staff' && call.permissions.ViewChannel === false),
    true,
    'other staff member retained an explicit channel access override',
  );
  assert.equal(
    calls.some(call => call.id === 'staff-member' && call.permissions.ViewChannel === true),
    true,
    'selected assignee did not retain access',
  );
});
