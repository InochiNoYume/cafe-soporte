const test = require('node:test');
const assert = require('node:assert/strict');
const { withTicketActionLock } = require('../src/utils/ticketActions');

test('only one state-changing operation can run on the same ticket at a time', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const first = withTicketActionLock('ticket-1', 'claim', async () => pending);
  await new Promise(resolve => setImmediate(resolve));

  await assert.rejects(
    withTicketActionLock('ticket-1', 'close', async () => true),
    /otra operación en curso/,
  );
  release();
  assert.equal(await first, undefined);
});

test('different tickets can be processed concurrently', async () => {
  const [first, second] = await Promise.all([
    withTicketActionLock('ticket-a', 'claim', async () => 'a'),
    withTicketActionLock('ticket-b', 'close', async () => 'b'),
  ]);
  assert.deepEqual([first, second], ['a', 'b']);
});

test('a failed operation releases its ticket lock', async () => {
  await assert.rejects(
    withTicketActionLock('ticket-3', 'transfer', async () => { throw new Error('expected'); }),
    /expected/,
  );
  assert.equal(
    await withTicketActionLock('ticket-3', 'reopen', async () => 'released'),
    'released',
  );
});
