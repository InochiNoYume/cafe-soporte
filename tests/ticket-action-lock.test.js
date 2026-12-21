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


test('a queued action times out with a clear error and never runs later', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const events = [];
  const first = withTicketActionLock('ticket-timeout', 'slow', async () => {
    events.push('first:start');
    await pending;
    events.push('first:end');
  });
  await new Promise(resolve => setImmediate(resolve));

  await assert.rejects(
    withTicketActionLock('ticket-timeout', 'queued', async () => {
      events.push('queued:ran');
    }, { queueTimeoutMs: 10 }),
    /esperó demasiado/,
  );

  release();
  await first;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['first:start', 'first:end']);
  assert.equal(
    await withTicketActionLock('ticket-timeout', 'retry', async () => 'available'),
    'available',
  );
});


test('the default action queue wait stays within Discord interaction lifetime', () => {
  const { DEFAULT_TICKET_ACTION_QUEUE_TIMEOUT_MS } = require('../src/utils/ticketActions');
  assert.equal(DEFAULT_TICKET_ACTION_QUEUE_TIMEOUT_MS, 14 * 60 * 1000);
  assert.ok(DEFAULT_TICKET_ACTION_QUEUE_TIMEOUT_MS > 12_000);
});

test('a queued action waits beyond the former 12-second limit by default', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const events = [];
  const first = withTicketActionLock('ticket-long-wait', 'slow-close', async () => {
    events.push('first:start');
    await pending;
    events.push('first:end');
  });
  await new Promise(resolve => setImmediate(resolve));
  const second = withTicketActionLock('ticket-long-wait', 'next-action', async () => {
    events.push('second:run');
    return 'done';
  });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(events, ['first:start']);
  release();
  await first;
  assert.equal(await second, 'done');
  assert.deepEqual(events, ['first:start', 'first:end', 'second:run']);
});


test('queue timeout applies only while waiting, not after the action starts', async () => {
  const events = [];
  let release;
  const running = new Promise(resolve => { release = resolve; });
  const first = withTicketActionLock('ticket-running-timeout', 'first', async () => 'ready');
  await first;
  const second = withTicketActionLock('ticket-running-timeout', 'long-action', async () => {
    events.push('started');
    await running;
    events.push('finished');
    return 'completed';
  }, { queueTimeoutMs: 10 });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(events, ['started']);
  release();
  assert.equal(await second, 'completed');
  assert.deepEqual(events, ['started', 'finished']);
});
