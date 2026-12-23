const test = require('node:test');
const assert = require('node:assert/strict');
const { findTicketMainMessage } = require('../src/utils/ticketActions');

function makeBatch(messages) {
  return {
    size: messages.length,
    find(predicate) { return messages.find(predicate); },
    last() { return messages[messages.length - 1]; },
    values() { return messages.values(); },
  };
}

function historyMessage(id) {
  return {
    id: String(id),
    author: { id: 'another-user' },
    embeds: [],
    components: [],
  };
}

test('main-message pagination stops when Discord repeats a history cursor', async () => {
  const page = makeBatch(Array.from({ length: 100 }, (_, index) => historyMessage(1000 - index)));
  let fetchCalls = 0;
  const channel = {
    messages: {
      cache: { find: () => undefined },
      async fetch() {
        fetchCalls++;
        return page;
      },
    },
  };
  const client = {
    user: { id: 'bot-id' },
    logger: { warn() {} },
  };

  const result = await findTicketMainMessage(channel, client);

  assert.equal(result, null);
  assert.equal(fetchCalls, 2, 'one latest-page fetch and one repeated-cursor fetch only');
});

test('main-message pagination stops after its fixed page budget', async () => {
  let fetchCalls = 0;
  let cursor = 10_000;
  const channel = {
    messages: {
      cache: { find: () => undefined },
      async fetch(options) {
        fetchCalls++;
        const items = Array.from({ length: 100 }, (_, index) => historyMessage(cursor - index));
        cursor -= 100;
        return makeBatch(items);
      },
    },
  };
  const client = {
    user: { id: 'bot-id' },
    logger: { warn() {} },
  };

  const result = await findTicketMainMessage(channel, client);

  assert.equal(result, null);
  assert.equal(fetchCalls, 12, 'the search is capped at twelve pages including the newest page');
});
