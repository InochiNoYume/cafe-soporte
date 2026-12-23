const test = require('node:test');
const assert = require('node:assert/strict');
const { withTicketActionLock, withTicketPermissionTransition } = require('../src/utils/ticketActions');

test('actions on the same ticket start immediately without a lock or queue', async () => {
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

  const second = await withTicketActionLock('ticket-1', 'claim', async () => {
    events.push('claim:start');
    return 'claimed';
  });
  assert.equal(second, 'claimed');
  assert.deepEqual(events, ['unclaim:start', 'claim:start']);

  release();
  assert.equal(await first, 'released');
  assert.deepEqual(events, ['unclaim:start', 'claim:start', 'unclaim:end']);
});

test('different tickets can be processed concurrently', async () => {
  const [first, second] = await Promise.all([
    withTicketActionLock('ticket-a', 'claim', async () => 'a'),
    withTicketActionLock('ticket-b', 'close', async () => 'b'),
  ]);
  assert.deepEqual([first, second], ['a', 'b']);
});

test('a failed operation does not prevent later actions', async () => {
  await assert.rejects(
    withTicketActionLock('ticket-3', 'transfer', async () => { throw new Error('expected'); }),
    /expected/,
  );
  assert.equal(
    await withTicketActionLock('ticket-3', 'reopen', async () => 'released'),
    'released',
  );
});

test('the same ticket can be used again after a previous operation settles', async () => {
  const events = [];
  await withTicketActionLock('ticket-4', 'unclaim', async () => {
    events.push('unclaim');
  });
  await withTicketActionLock('ticket-4', 'claim', async () => {
    events.push('claim');
  });
  assert.deepEqual(events, ['unclaim', 'claim']);
});

test('permission transitions reject overlap immediately and release the guard after completion', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const first = withTicketPermissionTransition('ticket-permissions', 'claim', async () => {
    await pending;
    return 'claimed';
  });

  await assert.rejects(
    withTicketPermissionTransition('ticket-permissions', 'unclaim', async () => 'released'),
    /Ya se está modificando el acceso/
  );

  finish();
  assert.equal(await first, 'claimed');
  assert.equal(
    await withTicketPermissionTransition('ticket-permissions', 'unclaim', async () => 'released'),
    'released'
  );
});
