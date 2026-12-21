/**
 * Only the ticket creator may rate a ticket.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = 'sqlite::memory:';
const db = require('../src/database');
const rateButton = require('../src/components/buttons/rateTicket');
const { formatRatingLabel } = require('../src/components/modals/rateComment');

const GUILD = 'g1';

test.before(async () => { await db.initDatabase(); });
test.after(async () => { await db.closeDatabase(); });

function interaction(userId, ticketId) {
  const calls = { reply: [], modal: 0 };
  return {
    calls,
    customId: `tb_rate:5:${ticketId}`,
    user: { id: userId },
    reply: async (payload) => { calls.reply.push(payload); },
    showModal: async () => { calls.modal++; },
  };
}

const client = { t: (key) => key };

test('the creator gets the rating modal', async () => {
  await db.createTicket({ channelId: 'r1', guildId: GUILD, creatorId: 'creator', type: 'support' });
  const ticket = await db.getTicketByChannel('r1');

  const i = interaction('creator', ticket.id);
  await rateButton.execute(client, i);

  assert.equal(i.calls.modal, 1);
  assert.equal(i.calls.reply.length, 0);
});

test('anyone else is refused', async () => {
  await db.createTicket({ channelId: 'r2', guildId: GUILD, creatorId: 'creator', type: 'support' });
  const ticket = await db.getTicketByChannel('r2');

  const i = interaction('staffer', ticket.id);
  await rateButton.execute(client, i);

  assert.equal(i.calls.modal, 0);
  assert.equal(i.calls.reply[0].content, 'messages.onlyCreatorCanRate');
});


test('rating labels show exactly the selected number of filled stars', () => {
  const labels = ['Muy malo', 'Malo', 'Regular', 'Bueno', 'Excelente'];
  const client = { t: key => labels[Number(key.split('.').pop()) - 1] };
  for (let rating = 1; rating <= 5; rating++) {
    const label = formatRatingLabel(client, rating);
    assert.equal((label.match(/★/g) ?? []).length, rating);
    assert.equal((label.match(/☆/g) ?? []).length, 5 - rating);
    assert.ok(label.endsWith(labels[rating - 1]));
  }
});

test('rating labels reject values outside the supported range', () => {
  assert.throws(() => formatRatingLabel({ t: () => 'x' }, 0), /entre 1 y 5/);
  assert.throws(() => formatRatingLabel({ t: () => 'x' }, 6), /entre 1 y 5/);
});
