const test = require('node:test');
const assert = require('node:assert/strict');
const { withTicketActionLock, withTicketPermissionTransition } = require('../src/utils/ticketActions');

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

test('actions on the same ticket are serialized in invocation order', async () => {
  const gate = deferred();
  const events = [];
  const first = withTicketActionLock('ticket-1', 'unclaim', async () => {
    events.push('unclaim:start');
    await gate.promise;
    events.push('unclaim:end');
    return 'released';
  });
  await new Promise(resolve => setImmediate(resolve));

  let secondFinished = false;
  const second = withTicketActionLock('ticket-1', 'claim', async () => {
    events.push('claim:start');
    secondFinished = true;
    return 'claimed';
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(secondFinished, false);
  assert.deepEqual(events, ['unclaim:start']);

  gate.resolve();
  assert.equal(await first, 'released');
  assert.equal(await second, 'claimed');
  assert.deepEqual(events, ['unclaim:start', 'unclaim:end', 'claim:start']);
});

test('different tickets can be processed concurrently', async () => {
  const [first, second] = await Promise.all([
    withTicketActionLock('ticket-a', 'claim', async () => 'a'),
    withTicketActionLock('ticket-b', 'close', async () => 'b'),
  ]);
  assert.deepEqual([first, second], ['a', 'b']);
});

test('a failed operation does not poison the queue for later actions', async () => {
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
  await withTicketActionLock('ticket-4', 'unclaim', async () => events.push('unclaim'));
  await withTicketActionLock('ticket-4', 'claim', async () => events.push('claim'));
  assert.deepEqual(events, ['unclaim', 'claim']);
});

test('permission transitions share the same queue as all other ticket actions', async () => {
  const gate = deferred();
  const events = [];
  const first = withTicketPermissionTransition('ticket-permissions', 'claim', async () => {
    events.push('claim:start');
    await gate.promise;
    events.push('claim:end');
    return 'claimed';
  });
  const second = withTicketActionLock('ticket-permissions', 'priority', async () => {
    events.push('priority');
    return 'priority-updated';
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['claim:start']);

  gate.resolve();
  assert.equal(await first, 'claimed');
  assert.equal(await second, 'priority-updated');
  assert.deepEqual(events, ['claim:start', 'claim:end', 'priority']);
});

test('missing ticket identifiers are rejected instead of sharing a global queue', async () => {
  await assert.rejects(
    withTicketActionLock(null, 'claim', async () => 'unexpected'),
    /identificar el canal/,
  );
});
