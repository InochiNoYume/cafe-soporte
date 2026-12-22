const test = require('node:test');
const assert = require('node:assert/strict');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const {
  buildTicketMessageComponents,
  withPriorityChannelName,
  replaceTicketTypeInChannelName,
} = require('../src/utils/ticketActions');
const { notifyTicketCreator } = require('../src/components/buttons/claimTicket');

test('ticket summary refresh keeps the notification preference button', () => {
  const client = {
    config: { userNotifications: { enabled: true } },
    t: key => key,
  };
  const actions = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('test-action').setLabel('Acción').setStyle(ButtonStyle.Secondary)
  );
  const rows = buildTicketMessageComponents(client, { notify_on_reply: 0 }, actions);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].components[0].data.custom_id, 'tb_notifyToggle');
  assert.equal(rows[1].components[0].data.label, 'buttons.notifyOff');
});

test('priority marker is replaced instead of duplicated in the channel name', () => {
  assert.equal(withPriorityChannelName('🟡-report-user-123', 'high'), '🟠-report-user-123');
  assert.equal(withPriorityChannelName('ticket-user-123', 'urgent'), '🔴-ticket-user-123');
});

test('changing ticket type replaces the old type instead of stacking both slugs', () => {
  const types = [{ codeName: 'support' }, { codeName: 'report' }, { codeName: 'request' }];
  assert.equal(
    replaceTicketTypeInChannelName('🟡-support-report-user-123', types[0], types[1], types, 'medium'),
    '🟡-report-user-123'
  );
});
test('claim notification does not DM a creator who did not opt in', async () => {
  let fetched = false;
  const client = {
    config: { userNotifications: { enabled: true } },
    users: { fetch: async () => { fetched = true; return { send: async () => {} }; } },
    logger: { info() {}, warn() {} },
  };
  const result = await notifyTicketCreator(client, {}, { id: 5, creator_id: 'user', notify_on_reply: 0 }, 'staff');
  assert.equal(result, null);
  assert.equal(fetched, false);
});

test('claim notification is sent only when the creator opted in', async () => {
  let sent = false;
  const client = {
    config: { userNotifications: { enabled: true }, mainColor: '#B86B2B' },
    users: { fetch: async () => ({ send: async () => { sent = true; } }) },
    logger: { info() {}, warn() {} },
  };
  const result = await notifyTicketCreator(client, {}, { id: 6, creator_id: 'user', notify_on_reply: 1 }, 'staff');
  assert.equal(result, 'dm');
  assert.equal(sent, true);
});

test('disabled notification feature suppresses claim DMs even if old row has opt-in', async () => {
  let fetched = false;
  const client = {
    config: { userNotifications: { enabled: false } },
    users: { fetch: async () => { fetched = true; return { send: async () => {} }; } },
    logger: { info() {}, warn() {} },
  };
  const result = await notifyTicketCreator(client, {}, { id: 7, creator_id: 'user', notify_on_reply: 1 }, 'staff');
  assert.equal(result, null);
  assert.equal(fetched, false);
});