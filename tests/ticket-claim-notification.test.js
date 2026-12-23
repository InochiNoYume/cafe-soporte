const test = require('node:test');
const assert = require('node:assert/strict');
const { notifyTicketCreator } = require('../src/components/buttons/claimTicket');

function fixture({ dmFails = false, channelFails = false } = {}) {
  const calls = { dm: 0, channel: 0, warnings: [] };
  const client = {
    config: { mainColor: '#B86B2B', userNotifications: { enabled: true } },
    users: {
      fetch: async () => ({
        send: async payload => {
          calls.dm++;
          assert.equal(payload.embeds[0].data.title, 'Tu ticket fue asignado');
          if (dmFails) throw new Error('DMs desactivados');
        },
      }),
    },
    logger: {
      info() {},
      warn: message => calls.warnings.push(message),
    },
  };
  const channel = {
    send: async payload => {
      calls.channel++;
      assert.equal(payload.content, '<@creator>');
      assert.deepEqual(payload.allowedMentions.users, ['creator']);
      if (channelFails) throw new Error('No se pudo publicar');
    },
  };
  const ticket = { id: 42, creator_id: 'creator', notify_on_reply: 1 };
  return { client, channel, ticket, calls };
}

test('claim notification is delivered by DM when possible', async () => {
  const f = fixture();
  assert.equal(await notifyTicketCreator(f.client, f.channel, f.ticket, 'staff'), 'dm');
  assert.equal(f.calls.dm, 1);
  assert.equal(f.calls.channel, 0);
});

test('claim notification does not expose a public mention when DMs fail', async () => {
  const f = fixture({ dmFails: true });
  assert.equal(await notifyTicketCreator(f.client, f.channel, f.ticket, 'staff'), null);
  assert.equal(f.calls.dm, 1);
  assert.equal(f.calls.channel, 0);
});

test('claim notification reports when both DM and channel delivery fail', async () => {
  const f = fixture({ dmFails: true, channelFails: true });
  assert.equal(await notifyTicketCreator(f.client, f.channel, f.ticket, 'staff'), null);
  assert.equal(f.calls.dm, 1);
  assert.equal(f.calls.channel, 0);
  assert.equal(f.calls.warnings.length, 1);
});
