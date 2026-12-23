const test = require('node:test');
const assert = require('node:assert/strict');
const { EmbedBuilder } = require('discord.js');
const { findTicketMainMessage, findTicketAuxiliaryMessages, buildTicketBanner, buildTicketSummaryFields, buildClosedTicketFields, buildReopenedTicketFields, buildClosedChannelName, buildReopenedChannelName, refreshTicketMessage } = require('../src/utils/ticketActions');

function collection(messages) {
  return {
    size: messages.length,
    find: predicate => messages.find(predicate),
    last: () => messages[messages.length - 1],
    values: () => messages.values(),
  };
}

function filler(id) {
  return { id: String(id), author: { id: 'bot' }, embeds: [], components: [] };
}

test('the main ticket message is found beyond the newest 100 messages', async () => {
  const olderMain = {
    id: 'old-main',
    author: { id: 'bot' },
    embeds: [{ fields: [{ name: 'Usuario', value: 'Test' }] }],
    components: [],
  };
  let calls = 0;
  const channel = {
    messages: {
      fetch: async options => {
        calls++;
        if (!options.before) return collection(Array.from({ length: 100 }, (_, i) => filler(1000 - i)));
        return collection([olderMain]);
      },
    },
  };

  const found = await findTicketMainMessage(channel, {
    user: { id: 'bot' },
    logger: { warn(...args) { console.error(...args); } },
  });

  assert.equal(found, olderMain);
  assert.equal(calls, 2);
});

test('the main ticket message is recognized with normalized Spanish summary labels', async () => {
  const localizedMain = {
    id: 'localized-main',
    author: { id: 'bot' },
    embeds: [{ fields: [
      { name: 'SOLICITANTE', value: '<@creator>' },
      { name: 'RESPONSABLE', value: 'Sin asignar' },
      { name: 'TIPO', value: 'Consulta general' },
    ] }],
    components: [],
  };
  const channel = {
    messages: {
      cache: collection([]),
      fetch: async () => collection([localizedMain]),
    },
  };

  const found = await findTicketMainMessage(channel, {
    user: { id: 'bot' },
    logger: { warn() {} },
  });

  assert.equal(found, localizedMain);
});

test('a history fetch error is handled without crashing ticket actions', async () => {
  const channel = { messages: { fetch: async () => { throw new Error('rate limited'); } } };
  const found = await findTicketMainMessage(channel, {
    user: { id: 'bot' },
    logger: { warn() {} },
  });
  assert.equal(found, null);
});

test('the main ticket message is found on the newest page without scanning older history', async () => {
  const recentMain = {
    id: 'recent-main',
    author: { id: 'bot' },
    embeds: [{ fields: [{ name: 'Usuario', value: 'Test' }] }],
    components: [],
  };
  let calls = 0;
  const channel = {
    messages: {
      cache: collection([]),
      fetch: async () => {
        calls++;
        return collection([filler('newer'), recentMain]);
      },
    },
  };

  const found = await findTicketMainMessage(channel, {
    user: { id: 'bot' },
    logger: { warn() {} },
  });

  assert.equal(found, recentMain);
  assert.equal(calls, 1);
});

test('the cached main ticket message is reused without a REST history request', async () => {
  const cachedMain = {
    id: 'cached-main',
    author: { id: 'bot' },
    embeds: [{ fields: [{ name: 'Usuario', value: 'Test' }] }],
    components: [],
  };
  let calls = 0;
  const channel = {
    messages: {
      cache: collection([filler('newer'), cachedMain]),
      fetch: async () => { calls++; return collection([]); },
    },
  };

  const found = await findTicketMainMessage(channel, {
    user: { id: 'bot' },
    logger: { warn() {} },
  });

  assert.equal(found, cachedMain);
  assert.equal(calls, 0);
});


test('auxiliary controls scan stops once the persistent summary is reached', async () => {
  const auxiliary = { id: 'aux', author: { id: 'bot' }, components: [{ components: [{ customId: 'notify' }] }] };
  const main = { id: 'main', author: { id: 'bot' }, components: [{ components: [{ customId: 'tb_ticketActions' }] }] };
  const olderAuxiliary = { id: 'older-aux', author: { id: 'bot' }, components: [{ components: [{ customId: 'old-control' }] }] };
  let calls = 0;
  const channel = {
    messages: {
      fetch: async () => {
        calls++;
        return collection([auxiliary, main, olderAuxiliary]);
      },
    },
  };

  const found = await findTicketAuxiliaryMessages(channel, {
    user: { id: 'bot' },
    logger: { warn() {} },
  }, 'main');

  assert.deepEqual(found, [auxiliary]);
  assert.equal(calls, 1);
});


test('open ticket banner is built as an embed that can share the main controls message', () => {
  const client = {
    config: {
      mainColor: '#B86B2B',
      ticketBanners: { open: { enabled: true, url: 'https://cdn.example/banner.png' } },
    },
    logger: { warn() {} },
  };
  const banner = buildTicketBanner(client, 'open');
  assert.ok(banner);
  assert.equal(banner.embed.data.image.url, 'https://cdn.example/banner.png');
  assert.equal(banner.files.length, 0);
  assert.match(banner.embed.data.footer.text, /Ticket Abierto/);
});

test('disabled ticket banner does not add an empty embed', () => {
  const banner = buildTicketBanner({
    config: { ticketBanners: { open: { enabled: false, url: '' } } },
    logger: { warn() {} },
  }, 'open');
  assert.equal(banner, null);
});


test('ticket summary keeps exactly one RESPONSABLE field after assignment', () => {
  const existing = [
    { name: 'SOLICITANTE', value: '<@creator>', inline: true },
    { name: 'RESPONSABLE', value: 'Sin asignar', inline: true },
    { name: 'ESTADO', value: 'ABIERTO', inline: true },
    { name: 'PRIORIDAD', value: '◇ Media', inline: true },
    { name: 'Encargado', value: '<@old-staff>', inline: true },
    { name: 'Tipo', value: 'Ayuda general', inline: true },
  ];
  const fields = buildTicketSummaryFields(existing, 'new-staff', { locale: {} });
  const assignees = fields.filter(field => ['RESPONSABLE', 'Responsable', 'ENCARGADO', 'Encargado', 'ASSIGNEE'].includes(field.name));
  assert.equal(assignees.length, 1);
  assert.equal(assignees[0].name, 'RESPONSABLE');
  assert.equal(assignees[0].value, '<@new-staff>');
  assert.equal(fields.some(field => field.name === 'Tipo'), false);
});

test('ticket summary displays Sin asignar in its single RESPONSABLE field after unclaim', () => {
  const fields = buildTicketSummaryFields([
    { name: 'RESPONSABLE', value: '<@former-staff>', inline: true },
    { name: 'Encargado', value: '<@former-staff>', inline: true },
  ], null, { locale: {} });
  assert.deepEqual(fields, [{ name: 'RESPONSABLE', value: 'Sin asignar', inline: true }]);
});


test('closing a legacy ticket normalizes state and assignee without duplicate fields', () => {
  const existing = [
    { name: 'SOLICITANTE', value: '<@creator>', inline: true },
    { name: 'RESPONSABLE', value: 'Sin asignar', inline: true },
    { name: 'ESTADO', value: 'ABIERTO', inline: true },
    { name: 'PRIORIDAD', value: '◇ Media', inline: true },
    { name: 'Encargado', value: '<@staff>', inline: true },
    { name: 'Estado', value: 'Cerrado', inline: true },
    { name: 'Tipo', value: 'Legacy type', inline: true },
  ];
  const fields = buildClosedTicketFields(
    existing,
    { claimed_by: 'staff', type: 'support' },
    { id: 'closer' },
    'Listo',
    { config: { ticketTypes: [{ codeName: 'support', name: 'Ayuda general' }] }, t: () => 'Sin motivo' },
  );
  const names = fields.map(field => field.name);
  assert.equal(names.filter(name => ['RESPONSABLE', 'Responsable', 'ENCARGADO', 'Encargado'].includes(name)).length, 1);
  assert.equal(names.filter(name => ['ESTADO', 'Estado'].includes(name)).length, 1);
  assert.equal(fields.find(field => field.name === 'ESTADO').value, 'CERRADO');
  assert.equal(fields.find(field => field.name === 'RESPONSABLE').value, '<@staff>');
  assert.equal(fields.find(field => field.name === 'TIPO').value, 'Ayuda general');
  assert.equal(fields.find(field => field.name === 'MOTIVO DE CIERRE').value, 'Listo');
});


test('reopening a closed ticket normalizes status and removes closure metadata', () => {
  const fields = buildReopenedTicketFields([
    { name: 'SOLICITANTE', value: '<@creator>', inline: true },
    { name: 'RESPONSABLE', value: '<@staff>', inline: true },
    { name: 'TIPO', value: 'Ayuda general', inline: true },
    { name: 'ESTADO', value: 'CERRADO', inline: true },
    { name: 'CERRADO POR', value: '<@closer>', inline: true },
    { name: 'MOTIVO DE CIERRE', value: 'Listo', inline: false },
  ]);
  assert.equal(fields.filter(field => field.name === 'ESTADO').length, 1);
  assert.equal(fields.find(field => field.name === 'ESTADO').value, 'ABIERTO');
  assert.equal(fields.some(field => ['CERRADO POR', 'MOTIVO DE CIERRE'].includes(field.name)), false);
  assert.equal(fields.filter(field => field.name === 'RESPONSABLE').length, 1);
});

test('claim/release presentation reuses the originating interaction message without fetching history', async () => {
  let fetchCalls = 0;
  let editCalls = 0;
  const mainMessage = {
    embeds: [new EmbedBuilder().setDescription('**Prioridad:** Media').addFields({ name: 'Usuario', value: '<@creator>' })],
    components: [],
    async edit(payload) { editCalls++; this.lastPayload = payload; return this; },
  };
  const channel = { messages: { fetch: async () => { fetchCalls++; throw new Error('history fetch must not run'); } } };
  const client = {
    user: { id: 'bot' },
    config: { claimOption: { claimButton: true }, closeOption: { closeButton: true }, ticketTypes: [] },
    locale: { embeds: { ticketOpened: { description: '**Prioridad:** {priority}' } } },
    t: key => key === 'priorities.medium' ? 'Media' : key,
    ticketTypeOf: () => null,
    logger: { warn() {} },
  };

  await refreshTicketMessage(channel, false, { priority: 'medium', claimed_by: null, type: 'support' }, {}, client, mainMessage);

  assert.equal(fetchCalls, 0);
  assert.equal(editCalls, 1);
  assert.equal(mainMessage.lastPayload.components.length, 1);
  assert.equal(Object.hasOwn(mainMessage.lastPayload, 'embeds'), false, 'refresh must not rewrite the immutable opening embed');
});


test('open, closed and reopened summaries keep one type and priority field', () => {
  const client = {
    locale: {},
    config: { ticketTypes: [{ codeName: 'support', name: 'Ayuda general' }] },
    t: key => key === 'priorities.high' ? 'Alta' : key,
  };
  const legacy = [
    { name: 'Tipo', value: 'Legacy type', inline: true },
    { name: 'TIPO', value: 'Duplicate type', inline: true },
    { name: 'Prioridad', value: 'Media', inline: true },
    { name: 'PRIORIDAD', value: 'Alta antigua', inline: true },
    { name: 'Estado', value: 'Abierto', inline: true },
    { name: 'ESTADO', value: 'CERRADO', inline: true },
  ];
  const open = buildTicketSummaryFields(legacy, 'staff', client, {
    status: 'open', type: 'support', priority: 'high', locked: 0,
  });
  for (const fields of [open,
    buildClosedTicketFields(legacy, { claimed_by: 'staff', type: 'support', priority: 'high' },
      { id: 'closer' }, 'Listo', client),
    buildReopenedTicketFields([
      ...legacy,
      { name: 'RESPONSABLE', value: '<@staff>' },
      { name: 'CERRADO POR', value: '<@closer>' },
    ], { claimed_by: 'staff', type: 'support', priority: 'high' }, client),
  ]) {
    assert.equal(fields.filter(field => field.name === 'TIPO').length, 1);
    assert.equal(fields.filter(field => field.name === 'PRIORIDAD').length, 1);
    assert.equal(fields.filter(field => field.name === 'ESTADO').length, 1);
  }
});


test('closing and reopening restore the same normalized channel name', () => {
  const closed = buildClosedChannelName('🟡-consulta-general', 'high');
  assert.equal(closed, 'closed-🟠-consulta-general');

  const reopened = buildReopenedChannelName(closed, 'high');
  assert.equal(reopened, '🟠-consulta-general');
});

test('reopening strips repeated legacy closed prefixes and normalizes priority', () => {
  assert.equal(
    buildReopenedChannelName('closed-closed-🟢-soporte-tecnico', 'urgent'),
    '🔴-soporte-tecnico',
  );
});
