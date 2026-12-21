const test = require('node:test');
const assert = require('node:assert/strict');
const { withTicketActionLock } = require('../src/utils/ticketActions');

test('state-changing operations on the same ticket are queued in order', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const events = [];
  const first = withTicketActionLock('ticket-1', 'unclaim', async () => {
    events.push('unclaim:start');
    await pending;
    events.push('unclaim:end');
    return 'released';
  });
  await new Promise(resolve => setImmediate(resolve));

  const second = withTicketActionLock('ticket-1', 'close', async () => {
    events.push('close:start');
    return 'closed';
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['unclaim:start']);

  release();
  assert.equal(await first, 'released');
  assert.equal(await second, 'closed');
  assert.deepEqual(events, ['unclaim:start', 'unclaim:end', 'close:start']);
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
