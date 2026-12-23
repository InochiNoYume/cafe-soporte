const test = require('node:test');
const assert = require('node:assert/strict');
const { OverwriteType } = require('discord.js');

const db = require('../src/database');
const originalGetTicketByChannel = db.getTicketByChannel;
const originalClaimTicket = db.claimTicket;
const originalUnclaimTicket = db.unclaimTicket;
const originalSetPriority = db.setPriority;
const originalLockTicket = db.lockTicket;
const originalUnlockTicket = db.unlockTicket;
const {
  addTicketParticipant,
  removeTicketParticipant,
  performTransfer,
  performClaim,
  performUnclaim,
  performPriorityChange,
  performLockChange,
} = require('../src/utils/ticketActions');

const ticket = {
  id: 42,
  channel_id: 'ticket-msk-actions',
  status: 'open',
  creator_id: 'creator',
  type: 'support',
  locked: 0,
  claimed_by: 'old-staff',
  priority: 'medium',
};

function overwrite(id, type, allow = [], deny = []) {
  return {
    id,
    type,
    allow: { toArray: () => [...allow] },
    deny: { toArray: () => [...deny] },
  };
}

function makeChannel() {
  const cache = new Map([
    ['staff-role', overwrite('staff-role', OverwriteType.Role, ['ViewChannel', 'SendMessages'])],
    ['old-staff', overwrite('old-staff', OverwriteType.Member, ['ViewChannel', 'SendMessages'])],
    ['creator', overwrite('creator', OverwriteType.Member, ['ViewChannel', 'SendMessages'])],
  ]);
  const calls = [];
  const members = new Map([
    ['actor', { id: 'actor', roles: { cache: new Set(['staff-role']) } }],
    ['old-staff', { id: 'old-staff', roles: { cache: new Set(['staff-role']) } }],
    ['new-staff', { id: 'new-staff', roles: { cache: new Set(['staff-role']) } }],
    ['guest', { id: 'guest', roles: { cache: new Set() } }],
  ]);
  const channel = {
    id: ticket.channel_id,
    name: 'ticket-support',
    guild: {
      roles: { cache: new Map([['staff-role', { id: 'staff-role' }]]) },
      members: {
        cache: members,
        fetch: async id => members.get(id) ?? null,
      },
    },
    permissionOverwrites: {
      cache,
      edit: async (id, permissions) => {
        calls.push(['edit', id, permissions]);
        const allow = Array.isArray(permissions.allow)
          ? [...permissions.allow]
          : Object.entries(permissions).filter(([, value]) => value === true).map(([key]) => key);
        const deny = Array.isArray(permissions.deny)
          ? [...permissions.deny]
          : Object.entries(permissions).filter(([, value]) => value === false).map(([key]) => key);
        cache.set(id, overwrite(id, cache.get(id)?.type ?? OverwriteType.Member, allow, deny));
      },
      delete: async id => {
        calls.push(['delete', id]);
        cache.delete(id);
      },
    },
    setTopic: async () => {},
    setName: async name => { channel.name = name; },
    messages: { fetch: async () => [] },
  };
  return { channel, calls };
}

function makeClient() {
  return {
    user: { id: 'bot' },
    ownerUserId: null,
    adminUserIds: new Set(),
    supervisorRoleIds: new Set(),
    config: {
      rolesWhoHaveAccessToTheTickets: ['staff-role'],
      ticketTypes: [{ codeName: 'support', staffRoles: ['staff-role'] }],
      claimOption: {},
    },
    ticketTypeOf: () => ({ codeName: 'support', staffRoles: ['staff-role'] }),
    isStaff: member => member.roles.cache.has('staff-role'),
    isStaffIn: async () => true,
    isSupervisor: () => false,
    isAdminUser: () => false,
    t: key => key,
    logger: { info() {}, warn() {}, error() {} },
  };
}

test('claim → release → claim can be repeated through the shared action flow', async () => {
  let current = { ...ticket, claimed_by: null, locked: 0 };
  db.getTicketByChannel = async () => ({ ...current });
  db.claimTicket = async (_channelId, staffId) => { current = { ...current, claimed_by: staffId }; };
  db.unclaimTicket = async () => { current = { ...current, claimed_by: null }; };

  const { channel } = makeChannel();
  const client = makeClient();

  const firstClaim = await performClaim(client, channel, { channel_id: ticket.channel_id }, 'actor');
  assert.equal(firstClaim.claimed_by, 'actor');
  assert.equal(current.claimed_by, 'actor');

  const released = await performUnclaim(client, channel, { channel_id: ticket.channel_id }, 'actor');
  assert.equal(released.claimed_by, null);
  assert.equal(current.claimed_by, null);

  const secondClaim = await performClaim(client, channel, { channel_id: ticket.channel_id }, 'old-staff');
  assert.equal(secondClaim.claimed_by, 'old-staff');
  assert.equal(current.claimed_by, 'old-staff');
});

test('add participant follows the direct MSK permission-overwrite flow', async () => {
  db.getTicketByChannel = async () => ({ ...ticket, locked: 0 });
  const { channel, calls } = makeChannel();
  await addTicketParticipant(makeClient(), channel, ticket, 'guest', { id: 'actor' });
  assert.deepEqual(calls, [['edit', 'guest', {
    ViewChannel: true, SendMessages: true, ReadMessageHistory: true,
  }]]);
});

test('remove participant deletes only the selected member overwrite', async () => {
  db.getTicketByChannel = async () => ({ ...ticket, claimed_by: 'old-staff' });
  const { channel, calls } = makeChannel();
  channel.permissionOverwrites.cache.set('guest', overwrite('guest', OverwriteType.Member, ['ViewChannel']));
  await removeTicketParticipant(makeClient(), channel, ticket, 'guest', { id: 'actor' });
  assert.deepEqual(calls, [['delete', 'guest']]);
  assert.equal(channel.permissionOverwrites.cache.has('guest'), false);
});

test('transfer reuses the claim/unclaim permission transitions and updates the assignee', async () => {
  let assignedTo = null;
  db.getTicketByChannel = async () => ({ ...ticket });
  db.claimTicket = async (_channelId, staffId) => { assignedTo = staffId; };
  const { channel, calls } = makeChannel();
  await performTransfer(makeClient(), channel, ticket, 'new-staff', 'actor');

  assert.equal(assignedTo, 'new-staff');
  assert.equal(channel.permissionOverwrites.cache.has('old-staff'), false);
  assert.equal(channel.permissionOverwrites.cache.get('new-staff')?.allow.toArray().includes('ViewChannel'), true);
  assert.equal(calls.some(([kind, id]) => kind === 'edit' && id === 'staff-role'), true);
});


test('transfer removes the former assignee access and grants the new assignee access', async () => {
  let assignedTo = null;
  db.getTicketByChannel = async () => ({ ...ticket });
  db.claimTicket = async (_channelId, staffId) => { assignedTo = staffId; };
  const { channel, calls } = makeChannel();

  await performTransfer(makeClient(), channel, ticket, 'new-staff', 'actor');

  assert.equal(assignedTo, 'new-staff');
  assert.equal(channel.permissionOverwrites.cache.has('old-staff'), false);
  assert.equal(channel.permissionOverwrites.cache.get('new-staff')?.allow.toArray().includes('ViewChannel'), true);
  const staffRoleUpdate = calls.findLast(([kind, id]) => kind === 'edit' && id === 'staff-role');
  assert.equal(staffRoleUpdate?.[2]?.ViewChannel, false);
});

test('transfer restores the original permissions when the SQLite update fails', async () => {
  db.getTicketByChannel = async () => ({ ...ticket });
  db.claimTicket = async () => { throw new Error('database unavailable'); };
  const { channel } = makeChannel();
  const originalRole = channel.permissionOverwrites.cache.get('staff-role');
  const originalOldStaff = channel.permissionOverwrites.cache.get('old-staff');

  await assert.rejects(
    performTransfer(makeClient(), channel, ticket, 'new-staff', 'actor'),
    /database unavailable/
  );

  const restoredRole = channel.permissionOverwrites.cache.get('staff-role');
  const restoredOldStaff = channel.permissionOverwrites.cache.get('old-staff');
  assert.deepEqual(restoredRole.allow.toArray(), originalRole.allow.toArray());
  assert.deepEqual(restoredOldStaff.allow.toArray(), originalOldStaff.allow.toArray());
  assert.equal(channel.permissionOverwrites.cache.has('new-staff'), false);
});

test('priority helper commits the selected value through the shared action', async () => {
  let savedPriority = null;
  db.getTicketByChannel = async () => ({ ...ticket, priority: 'medium' });
  db.setPriority = async (_channelId, value) => { savedPriority = value; };
  const { channel } = makeChannel();
  const updated = await performPriorityChange(makeClient(), channel, ticket, 'urgent', { id: 'actor' });
  assert.equal(savedPriority, 'urgent');
  assert.equal(updated.priority, 'urgent');
  // Channel naming is intentionally detached from the interaction response.
  await new Promise(resolve => setImmediate(resolve));
  assert.match(channel.name, /^🔴-/u);
});

test('lock helper updates participant permissions and persists the locked state', async () => {
  let locked = false;
  db.getTicketByChannel = async () => ({ ...ticket, locked: 0 });
  db.lockTicket = async () => { locked = true; };
  const { channel, calls } = makeChannel();
  const updated = await performLockChange(makeClient(), channel, ticket, true, { id: 'actor' });
  assert.equal(locked, true);
  assert.equal(updated.locked, 1);
  assert.equal(calls.some(([kind, id, perms]) => kind === 'edit' && id === 'creator' && perms.SendMessages === false), true);
});

test('lock helper restores permission snapshots when the database write fails', async () => {
  db.getTicketByChannel = async () => ({ ...ticket, locked: 0 });
  db.lockTicket = async () => { throw new Error('database unavailable'); };
  const { channel, calls } = makeChannel();
  await assert.rejects(
    performLockChange(makeClient(), channel, ticket, true, { id: 'actor' }),
    /database unavailable/
  );
  assert.equal(calls.some(([kind, id, perms]) => kind === 'edit' && id === 'creator' && Array.isArray(perms.allow) && perms.allow.includes('SendMessages')), true);
});

test.after(() => {
  db.getTicketByChannel = originalGetTicketByChannel;
  db.claimTicket = originalClaimTicket;
  db.unclaimTicket = originalUnclaimTicket;
  db.setPriority = originalSetPriority;
  db.lockTicket = originalLockTicket;
  db.unlockTicket = originalUnlockTicket;
});
