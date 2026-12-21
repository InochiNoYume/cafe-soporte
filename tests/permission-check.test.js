const test = require('node:test');
const assert = require('node:assert/strict');
const { REQUIRED, OPTIONAL } = require('../src/utils/permissionCheck');

test('the ticket bot requests only the permissions it actually uses', () => {
  const names = REQUIRED.map(([name]) => name);
  assert.ok(names.includes('ManageRoles'));
  assert.ok(names.includes('ManageChannels'));
  assert.ok(!names.includes('ManageMessages'));
  assert.ok(!names.includes('ManageWebhooks'));
  assert.deepEqual(OPTIONAL, []);
});

test('startup hierarchy check only warns for roles the bot actually edits', () => {
  const { checkBotPermissions } = require('../src/utils/permissionCheck');
  const { PermissionFlagsBits } = require('discord.js');
  const previousGuild = process.env.GUILD_ID;
  process.env.GUILD_ID = 'guild';
  const warnings = [];
  const roles = new Map([
    ['staff', { id: 'staff', name: 'Staff', position: 15 }],
    ['blocked', { id: 'blocked', name: 'Blocked', position: 99 }],
    ['required', { id: 'required', name: 'Required', position: 98 }],
  ]);
  const me = {
    permissions: { has: permission => permission !== PermissionFlagsBits.Administrator },
    roles: { highest: { position: 10 } },
  };
  const client = {
    guilds: { cache: new Map([['guild', { members: { me }, roles: { cache: roles } }]]) },
    config: {
      rolesWhoHaveAccessToTheTickets: [],
      ticketTypes: [{ staffRoles: ['staff'], cantAccess: ['blocked'], requiredRoles: ['required'] }],
    },
    supervisorRoleIds: [],
    logger: { info() {}, warn: message => warnings.push(message), error() {} },
  };
  try {
    const result = checkBotPermissions(client);
    assert.deepEqual(result.missing, []);
    assert.equal(warnings.some(message => message.includes('blocked')), false);
    assert.equal(warnings.some(message => message.includes('required')), false);
    assert.equal(warnings.some(message => message.includes('Staff')), true);
  } finally {
    if (previousGuild === undefined) delete process.env.GUILD_ID;
    else process.env.GUILD_ID = previousGuild;
  }
});
