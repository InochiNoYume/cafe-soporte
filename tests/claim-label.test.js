'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { updateChannelTopic, refreshTicketMessage } = require('../src/utils/ticketActions');
const pl = require('../locales/pl.json');

function makeClient(locale) {
  return {
    locale,
    config: { closeOption: { closeButton: true }, claimOption: { claimButton: true }, ticketTypes: [] },
    user: { id: 'bot' },
    t: (key) => key.split('.').reduce((o, k) => (o ? o[k] : undefined), locale) ?? key,
    logger: { warn() {}, info() {}, error() {} },
  };
}

function makeChannel(fields) {
  const state = { topic: null, edited: null };
  const message = {
    author: { id: 'bot' },
    embeds: [{ title: 'Ticket', description: '**Priorytet:** 🟡', fields }],
    components: [{ components: [{ customId: 'tb_claim' }] }],
    edit: async (payload) => { state.edited = payload; },
  };
  return {
    state,
    setTopic: async (topic) => { state.topic = topic; },
    messages: { fetch: async () => [message] },
  };
}

test('channel topic uses the translated claim label', async () => {
  const channel = makeChannel([]);
  await updateChannelTopic(channel, { priority: 'medium' }, { claimedBy: '123' }, makeClient(pl));
  assert.match(channel.state.topic, /◇ Przejęte przez <@123>/);
  assert.doesNotMatch(channel.state.topic, /Claimed by/);
});

test('claiming refreshes only the action menu, not the opening embed', async () => {
  const channel = makeChannel([]);
  await refreshTicketMessage(
    channel, true, { priority: 'medium', claimed_by: '123' }, {}, makeClient(pl)
  );
  const options = channel.state.edited.components[0].components[0].options.map(option => option.value);
  assert.ok(options.includes('unclaim'));
  assert.ok(!options.includes('claim'));
  assert.equal(Object.hasOwn(channel.state.edited, 'embeds'), false);
});

test('refresh leaves legacy opening embed fields untouched', async () => {
  const channel = makeChannel([{ name: '🙋 Claimed by', value: '<@1>', inline: true }]);
  const originalFields = channel.state.edited;
  await refreshTicketMessage(
    channel, true, { priority: 'medium', claimed_by: '123' }, {}, makeClient(pl)
  );
  assert.equal(Object.hasOwn(channel.state.edited, 'embeds'), false);
  assert.equal(channel.state.edited.components[0].components[0].options.some(option => option.value === 'unclaim'), true);
});

test('unclaiming switches the action menu without editing the embed', async () => {
  const channel = makeChannel([{ name: '🙋 Przejęte przez', value: '<@123>', inline: true }]);
  await refreshTicketMessage(
    channel, false, { priority: 'medium', claimed_by: null }, {}, makeClient(pl)
  );
  const options = channel.state.edited.components[0].components[0].options.map(option => option.value);
  assert.ok(options.includes('claim'));
  assert.ok(!options.includes('unclaim'));
  assert.equal(Object.hasOwn(channel.state.edited, 'embeds'), false);
});
