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

test('the rating modal acknowledges immediately and rejects a non-creator on submission', async () => {
  await db.createTicket({ channelId: 'r2', guildId: GUILD, creatorId: 'creator', type: 'support' });
  const ticket = await db.getTicketByChannel('r2');

  const button = interaction('staffer', ticket.id);
  await rateButton.execute(client, button);
  assert.equal(button.calls.modal, 1);
  assert.equal(button.calls.reply.length, 0);

  const edits = [];
  const modal = {
    customId: `tb_modalRate:5:${ticket.id}`,
    user: { id: 'staffer' },
    fields: { getTextInputValue: () => '' },
    deferReply: async () => {},
    editReply: async payload => edits.push(payload),
  };
  await require('../src/components/modals/rateComment').execute({
    t: key => key,
    logger: { warn() {}, error() {} },
    config: {},
  }, modal);
  assert.equal(edits[0].content, 'messages.onlyCreatorCanRate');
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


test('modal submission acknowledges with deferReply and publishes the saved rating', async () => {
  await db.createTicket({ channelId: 'r3', guildId: GUILD, creatorId: 'creator', type: 'support' });
  const ticket = await db.getTicketByChannel('r3');
  const calls = { deferred: 0, edits: [], posts: [] };
  const modalClient = {
    t: key => ({
      'ratings.1': 'Muy malo',
    }[key] ?? key),
    config: { mainColor: '#B86B2B', ratingSystem: { ratingsChannelId: 'ratings' }, ticketTypes: [] },
    channels: {
      fetch: async id => id === 'ratings' ? {
        send: async payload => { calls.posts.push(payload); },
      } : null,
    },
    logger: { warn() {}, error() {} },
  };
  const modal = {
    customId: `tb_modalRate:1:${ticket.id}`,
    user: { id: 'creator', displayAvatarURL: () => 'https://example.invalid/avatar.png' },
    fields: { getTextInputValue: () => '' },
    deferReply: async payload => { calls.deferred++; calls.deferPayload = payload; },
    editReply: async payload => { calls.edits.push(payload); },
  };

  await require('../src/components/modals/rateComment').execute(modalClient, modal);

  assert.equal(calls.deferred, 1);
  assert.equal(calls.deferPayload.flags, require('discord.js').MessageFlags.Ephemeral);
  assert.equal(calls.edits.length, 1);
  assert.equal(calls.posts.length, 1);
  const ratingField = calls.posts[0].embeds[0].data.fields.find(field => field.name === 'embeds.ratingPost.ratingField');
  assert.equal(ratingField.value, '★☆☆☆☆ Muy malo');
});


test('simultaneous rating submissions cannot overwrite the first stored rating', async () => {
  await db.createTicket({ channelId: 'r4', guildId: GUILD, creatorId: 'creator', type: 'support' });
  const ticket = await db.getTicketByChannel('r4');

  const results = await Promise.allSettled([
    db.addRating(ticket.id, 'creator', 1, 'first'),
    db.addRating(ticket.id, 'creator', 5, 'second'),
  ]);

  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
  const saved = await db.getRating(ticket.id);
  assert.ok([1, 5].includes(saved.rating));
  assert.ok(['first', 'second'].includes(saved.comment));
});
