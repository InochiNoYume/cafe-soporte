const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = 'sqlite::memory:';
const db = require('../src/database');

test.before(async () => { await db.initDatabase(); });
test.after(async () => { await db.closeDatabase(); });

test('two concurrent notification clicks toggle the persisted value twice', async () => {
  await db.createTicket({
    channelId: 'notify-ticket',
    guildId: 'notify-guild',
    creatorId: 'creator',
    type: 'support',
  });

  const initial = await db.getTicketByChannel('notify-ticket');
  assert.equal(Number(initial.notify_on_reply) || 0, 0);

  await Promise.all([
    db.toggleNotifyOnReply('notify-ticket'),
    db.toggleNotifyOnReply('notify-ticket'),
  ]);

  const final = await db.getTicketByChannel('notify-ticket');
  assert.equal(Number(final.notify_on_reply) || 0, 0);
});

test('a notification toggle returns the new persisted value', async () => {
  await db.createTicket({
    channelId: 'notify-ticket-single',
    guildId: 'notify-guild',
    creatorId: 'creator',
    type: 'support',
  });

  assert.equal(await db.toggleNotifyOnReply('notify-ticket-single'), 1);
  assert.equal(await db.toggleNotifyOnReply('notify-ticket-single'), 0);
});
