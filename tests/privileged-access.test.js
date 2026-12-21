const test = require('node:test');
const assert = require('node:assert/strict');
const { TicketClient } = require('../src/client');
const creditos = require('../src/commands/creditos');
const blacklist = require('../src/commands/blacklist');

test('only configured IDs can use bot admin commands', () => {
  const client = new TicketClient();
  client.ownerUserId = '111111111111111111';
  client.adminUserIds = new Set(['222222222222222222']);

  assert.equal(client.isAdminUser({ id: client.ownerUserId }), true);
  assert.equal(client.isAdminUser({ id: '222222222222222222' }), true);
  assert.equal(client.isAdminUser({ id: '333333333333333333' }), false);
  assert.equal(client.isStaff({ id: '222222222222222222' }), true);
  assert.equal(client.isAnyStaff({ id: '222222222222222222' }), true);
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

test('configured supervisor roles grant supervisor and staff access', () => {
  const client = new TicketClient();
  client.ownerUserId = '';
  client.supervisorRoleIds = new Set(['444444444444444444']);
  const supervisor = {
    id: '555555555555555555',
    roles: { cache: new Set(['444444444444444444']) },
    permissions: { has: () => false },
  };

  assert.equal(client.isSupervisor(supervisor), true);
  assert.equal(client.isStaff(supervisor), true);
  assert.equal(client.isAnyStaff(supervisor), true);
});


test('/creditos is exclusive to OWNERBOT, not ADMIN', async () => {
  const client = new TicketClient();
  client.ownerUserId = '111111111111111111';
  client.adminUserIds = new Set(['222222222222222222']);
  client.config = { mainColor: '#B86B2B' };

  let adminReply;
  await creditos.execute(client, {
    user: { id: '222222222222222222' },
    reply: async payload => { adminReply = payload; },
  });
  assert.match(adminReply.content, /exclusivo de OWNERBOT/);
  assert.equal(adminReply.embeds, undefined);

  let ownerReply;
  await creditos.execute(client, {
    user: { id: '111111111111111111' },
    reply: async payload => { ownerReply = payload; },
  });
  assert.equal(ownerReply.embeds.length, 1);
});


test('/blacklist rejects users outside ADMIN_USER_IDS', async () => {
  const client = new TicketClient();
  client.ownerUserId = '111111111111111111';
  client.adminUserIds = new Set(['222222222222222222']);
  let response;
  const interaction = {
    user: { id: '333333333333333333' },
    reply: async payload => { response = payload; },
    options: { getSubcommand: () => { throw new Error('must not read command options'); } },
  };

  await blacklist.execute(client, interaction);

  assert.match(response.content, /requiere acceso \\[ADMIN\\]/);
  assert.ok(response.flags);
});
