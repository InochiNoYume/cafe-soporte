const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../src/events/interactionCreate');

function client({ command = null } = {}) {
  return {
    configPending: [],
    commands: new Map(command ? [['explode', command]] : []),
    components: new Map(),
    t: key => key,
    logger: { error() {}, warn() {} },
  };
}

function baseInteraction() {
  return {
    isChatInputCommand: () => false,
    isContextMenuCommand: () => false,
    isAutocomplete: () => false,
    isButton: () => false,
    isStringSelectMenu: () => false,
    isUserSelectMenu: () => false,
    isModalSubmit: () => false,
  };
}

test('a thrown command edits its deferred response instead of leaving it thinking', async () => {
  const calls = [];
  const interaction = {
    ...baseInteraction(),
    isChatInputCommand: () => true,
    commandName: 'explode',
    deferred: true,
    replied: false,
    editReply: async payload => { calls.push(['editReply', payload]); },
    followUp: async payload => { calls.push(['followUp', payload]); },
  };
  const bot = client({ command: { execute: async () => { throw new Error('test failure'); } } });

  await handler.execute(bot, interaction);

  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'editReply');
  assert.equal(calls[0][1].content, 'messages.internalError');
});

test('an already replied interaction receives a follow-up for later errors', async () => {
  const calls = [];
  const interaction = {
    ...baseInteraction(),
    isChatInputCommand: () => true,
    commandName: 'explode',
    deferred: true,
    replied: true,
    editReply: async () => { calls.push('editReply'); },
    followUp: async () => { calls.push('followUp'); },
  };
  const bot = client({ command: { execute: async () => { throw new Error('test failure'); } } });

  await handler.execute(bot, interaction);

  assert.deepEqual(calls, ['followUp']);
});

test('an unregistered component receives an ephemeral response instead of timing out', async () => {
  const calls = [];
  const interaction = {
    ...baseInteraction(),
    isButton: () => true,
    customId: 'tb_missing',
    reply: async payload => { calls.push(payload); },
  };

  await handler.execute(client(), interaction);

  assert.equal(calls.length, 1);
  assert.match(calls[0].content, /ya no está disponible/);
});

test('a missing slash command receives an ephemeral response', async () => {
  let response;
  const interaction = {
    ...baseInteraction(),
    isChatInputCommand: () => true,
    commandName: 'missing',
    reply: async payload => { response = payload; },
  };

  await handler.execute(client(), interaction);

  assert.match(response.content, /no está disponible/);
  assert.ok(response.flags);
});

test('autocomplete is acknowledged with an empty result when configuration is pending', async () => {
  let choices;
  const interaction = {
    ...baseInteraction(),
    isAutocomplete: () => true,
    respond: async value => { choices = value; },
  };
  const bot = client();
  bot.configPending = ['GUILD_ID missing'];

  await handler.execute(bot, interaction);

  assert.deepEqual(choices, []);
});
