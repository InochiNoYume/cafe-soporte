const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = 'sqlite::memory:';
const db = require('../src/database');
const ticketActions = require('../src/utils/ticketActions');

const originalClose = ticketActions.performClose;
const originalReopen = ticketActions.performReopen;

// Keep the handler test focused on command/button dispatch and SQLite state
// transitions. The real Discord permission/message lifecycle is covered by the
// ticketActions unit tests and requires a live Discord guild for full validation.
ticketActions.performClose = async (_client, channel, _ticket, closer, reason) => {
  const current = await db.getTicketByChannel(channel.id);
  if (!current || current.status !== 'open') return null;
  await db.closeTicket(channel.id, closer.id, reason, null);
  return db.getTicketByChannel(channel.id);
};
ticketActions.performReopen = async (_client, channel) => {
  const current = await db.getTicketByChannel(channel.id);
  if (!current || current.status !== 'closed') throw new Error('Ticket is not closed');
  await db.reopenTicket(channel.id);
  return db.getTicketByChannel(channel.id);
};

const closeCommand = require('../src/commands/close');
const reopenCommand = require('../src/commands/reopen');
const closeButton = require('../src/components/buttons/closeTicket');
const reopenButton = require('../src/components/buttons/reopenTicket');

test.before(async () => { await db.initDatabase(); });
test.after(async () => {
  ticketActions.performClose = originalClose;
  ticketActions.performReopen = originalReopen;
  await db.closeDatabase();
});

function makeClient() {
  return {
    config: {
      closeOption: { askReason: false, whoCanCloseTicket: 'STAFFONLY' },
      reopenOption: { enabled: true, whoCanReopen: 'EVERYONE' },
    },
    t: key => key,
    isStaffIn: async () => true,
    logger: { error() {}, warn() {}, info() {} },
  };
}

function makeInteraction(channelId, responses) {
  return {
    channelId,
    channel: { id: channelId },
    member: { id: 'staff' },
    user: { id: 'staff', tag: 'staff#0' },
    message: { id: 'main-ticket-message' },
    options: { getString: () => 'Prueba consecutiva' },
    async deferReply() {},
    async editReply(payload) { const response = typeof payload === 'string' ? { content: payload } : payload; responses.push(response); return response; },
  };
}

test('command and button handlers support consecutive close → reopen cycles', async () => {
  const channelId = 'lifecycle-command-button';
  await db.createTicket({
    channelId,
    guildId: 'guild-test',
    creatorId: 'creator-test',
    type: 'support',
  });
  const client = makeClient();
  const responses = [];

  await closeCommand.execute(client, makeInteraction(channelId, responses));
  assert.equal((await db.getTicketByChannel(channelId)).status, 'closed');

  await reopenCommand.execute(client, makeInteraction(channelId, responses));
  assert.equal((await db.getTicketByChannel(channelId)).status, 'open');

  await closeButton.execute(client, makeInteraction(channelId, responses));
  assert.equal((await db.getTicketByChannel(channelId)).status, 'closed');

  await reopenButton.execute(client, makeInteraction(channelId, responses));
  assert.equal((await db.getTicketByChannel(channelId)).status, 'open');

  assert.equal(responses.length, 4);
  assert.match(String(responses[0]?.content), /cerró correctamente/i);
  assert.match(String(responses[1]?.content), /reabrió correctamente/i);
  assert.match(String(responses[2]?.content), /cerró correctamente/i);
  assert.match(String(responses[3]?.content), /reabrió correctamente/i);
});
