const test = require('node:test');
const assert = require('node:assert/strict');
const { withTicketActionLock } = require('../src/utils/ticketActions');

test('a second action on the same ticket is rejected immediately instead of queued', async () => {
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

  await assert.rejects(
    withTicketActionLock('ticket-1', 'claim', async () => {
      events.push('claim:ran');
    }),
    /acción en curso/,
  );
  assert.deepEqual(events, ['unclaim:start']);

  release();
  assert.equal(await first, 'released');
  assert.equal(
    await withTicketActionLock('ticket-1', 'claim', async () => 'claimed'),
    'claimed',
  );
  assert.deepEqual(events, ['unclaim:start', 'unclaim:end']);
});

test('different tickets can be processed concurrently', async () => {
  const [first, second] = await Promise.all([
    withTicketActionLock('ticket-a', 'claim', async () => 'a'),
    withTicketActionLock('ticket-b', 'close', async () => 'b'),
  ]);
  assert.deepEqual([first, second], ['a', 'b']);
});

test('a failed operation releases its ticket guard', async () => {
  await assert.rejects(
    withTicketActionLock('ticket-3', 'transfer', async () => { throw new Error('expected'); }),
    /expected/,
  );
  assert.equal(
    await withTicketActionLock('ticket-3', 'reopen', async () => 'released'),
    'released',
  );
});

test('the same ticket can be used again as soon as the previous operation settles', async () => {
  const events = [];
  await withTicketActionLock('ticket-4', 'unclaim', async () => {
    events.push('unclaim');
  });
  await withTicketActionLock('ticket-4', 'claim', async () => {
    events.push('claim');
  });
  assert.deepEqual(events, ['unclaim', 'claim']);
});
