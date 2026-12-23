const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/database');
const { parseColor, ticketReopenedEmbed } = require('../src/utils/embeds');
const { shouldSendRatingRequest } = require('../src/utils/ticketActions');

const originalGetRating = db.getRating;

test('embed colors accept only the Café Soporte brown palette', () => {
  assert.equal(parseColor('#B86B2B'), 0xB86B2B);
  assert.equal(parseColor('#F7D08A'), 0xF7D08A);
  assert.equal(parseColor('#6E473B'), 0x6E473B);
  assert.equal(parseColor('#586E38'), 0xB86B2B);
  assert.equal(parseColor('#57F287'), 0xB86B2B);
  assert.equal(parseColor('#5865F2'), 0xB86B2B);
});

test('reopened ticket embed falls back to a brown color', () => {
  const client = {
    config: { embedText: {}, embedColors: { ticketReopened: '#57F287' } },
    t: key => key,
  };
  const embed = ticketReopenedEmbed(client, { reopener: { id: 'staff' } });
  assert.equal(embed.data.color, 0xB86B2B);
  assert.equal(embed.data.author.name, 'CAFETERÍA HUMILDE  /  ESTADO DE SOLICITUD');
});

test('a ticket with an existing rating is not eligible for another rating request', async () => {
  db.getRating = async ticketId => ({ ticket_id: ticketId, rating: 5 });
  assert.equal(await shouldSendRatingRequest(42, { logger: { info() {}, warn() {} } }), false);
});

test('a ticket without a rating can receive its first rating request', async () => {
  db.getRating = async () => null;
  assert.equal(await shouldSendRatingRequest(43, { logger: { info() {}, warn() {} } }), true);
});

test('rating request is suppressed when existing-rating lookup fails', async () => {
  db.getRating = async () => { throw new Error('database unavailable'); };
  assert.equal(await shouldSendRatingRequest(44, { logger: { info() {}, warn() {} } }), false);
});

test.after(() => { db.getRating = originalGetRating; });
