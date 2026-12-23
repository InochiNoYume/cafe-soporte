const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchAllMessages } = require('../src/utils/transcript');

function collection(ids) {
  const result = new Map(ids.map(id => [id, { id }]));
  result.last = () => [...result.values()].at(-1);
  return result;
}

test('transcript history paginates beyond 100 messages and returns oldest first', async () => {
  const calls = [];
  const channel = {
    messages: {
      fetch: async options => {
        calls.push(options);
        if (!options.before) return collection(Array.from({ length: 100 }, (_, i) => String(150 - i)));
        if (options.before === '51') return collection(Array.from({ length: 50 }, (_, i) => String(50 - i)));
        throw new Error('unexpected cursor');
      },
    },
  };

  const messages = await fetchAllMessages(channel);
  assert.equal(messages.length, 150);
  assert.equal(messages[0].id, '1');
  assert.equal(messages.at(-1).id, '150');
  assert.equal(calls.length, 2);
});

test('transcript history stops rather than looping on a repeated Discord cursor', async () => {
  const repeated = collection(Array.from({ length: 100 }, (_, i) => String(100 - i)));
  const channel = { messages: { fetch: async () => repeated } };
  await assert.rejects(fetchAllMessages(channel), /repeated message cursor/);
});
