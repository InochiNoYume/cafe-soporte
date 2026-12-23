const test = require('node:test');
const assert = require('node:assert/strict');
const { sendStaffReplyNotification } = require('../src/events/messageCreate');

function fixture(overrides = {}) {
  const calls = { sent: 0, persisted: 0, warnings: [] };
  const client = {
    t: key => key,
    config: { mainColor: '#B86B2B' },
    logger: {
      warn: message => calls.warnings.push(message),
      error() {},
    },
  };
  const message = { channelId: 'ticket-channel', guildId: 'guild-id' };
  const ticket = {
    creator_id: 'creator-id',
    channel_id: 'ticket-channel',
    type: 'support',
    notify_on_reply: 1,
    last_notify_sent: null,
    ...overrides,
  };
  const creator = {
    user: {
      send: async () => { calls.sent += 1; },
    },
  };
  const args = {
    client, message, ticket, now: 1_000_000,
    fetchCreator: async () => creator,
    persistSent: async () => { calls.persisted += 1; },
  };
  return { args, calls, creator };
}

test('notification sends a DM and persists cooldown after successful delivery', async () => {
  const { args, calls } = fixture();
  assert.equal(await sendStaffReplyNotification(args), true);
  assert.equal(calls.sent, 1);
  assert.equal(calls.persisted, 1);
});

test('notification does nothing when the creator did not opt in', async () => {
  const { args, calls } = fixture({ notify_on_reply: 0 });
  assert.equal(await sendStaffReplyNotification(args), false);
  assert.equal(calls.sent, 0);
  assert.equal(calls.persisted, 0);
});

test('notification respects the 30-minute per-ticket cooldown', async () => {
  const { args, calls } = fixture({ last_notify_sent: 1_000_000 - 10 * 60_000 });
  assert.equal(await sendStaffReplyNotification(args), false);
  assert.equal(calls.sent, 0);
  assert.equal(calls.persisted, 0);
});

test('failed DM does not consume the notification cooldown', async () => {
  const { args, calls, creator } = fixture();
  creator.user.send = async () => { calls.sent += 1; throw new Error('DMs disabled'); };
  assert.equal(await sendStaffReplyNotification(args), false);
  assert.equal(calls.sent, 1);
  assert.equal(calls.persisted, 0);
  assert.match(calls.warnings[0], /DMs disabled/);
});

test('missing creator does not consume the notification cooldown', async () => {
  const { args, calls } = fixture();
  args.fetchCreator = async () => null;
  assert.equal(await sendStaffReplyNotification(args), false);
  assert.equal(calls.sent, 0);
  assert.equal(calls.persisted, 0);
});

test('notification accepts a User object when the creator is no longer in the guild', async () => {
  const { args, calls, creator } = fixture();
  args.fetchCreator = async () => creator.user;
  assert.equal(await sendStaffReplyNotification(args), true);
  assert.equal(calls.sent, 1);
  assert.equal(calls.persisted, 1);
});
