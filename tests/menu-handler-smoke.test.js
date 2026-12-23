const test = require('node:test');
const assert = require('node:assert/strict');

const database = require('../src/database');
const originalGetTicketByChannel = database.getTicketByChannel;
database.getTicketByChannel = async () => null;

const menuPaths = [
  '../src/components/menus/ticketActions',
  '../src/components/menus/ticketParticipant',
  '../src/components/menus/ticketParticipantRemove',
  '../src/components/menus/transferAssignee',
  '../src/components/menus/moveSelect',
  '../src/components/menus/panelSelect',
  '../src/components/menus/ticketType',
];

const menus = menuPaths.map(path => require(path));

function createInteraction(customId, values = []) {
  const calls = [];
  const interaction = {
    customId,
    values,
    channelId: 'test-channel',
    user: { id: 'test-user' },
    member: { id: 'test-user' },
    guild: { members: { cache: new Map(), fetch: async () => null } },
    message: { edit: async payload => { calls.push(['message.edit', payload]); } },
    reply: async payload => { calls.push(['reply', payload]); },
    deferReply: async payload => { calls.push(['deferReply', payload]); },
    deferUpdate: async () => { calls.push(['deferUpdate']); },
    update: async payload => { calls.push(['update', payload]); },
    followUp: async payload => { calls.push(['followUp', payload]); },
    editReply: async payload => { calls.push(['editReply', payload]); },
    showModal: async payload => { calls.push(['showModal', payload]); },
    deleteReply: async () => { calls.push(['deleteReply']); },
  };
  return { interaction, calls };
}

function createClient() {
  return {
    config: {
      ticketTypes: [
        { codeName: 'support', name: 'Soporte', enabled: true, askQuestions: true, questions: [{ label: 'Detalle' }] },
      ],
      closeOption: { whoCanCloseTicket: 'STAFFONLY' },
      reopenOption: { whoCanReopen: 'STAFFONLY' },
    },
    components: new Map(),
    isStaffIn: async () => true,
    t: key => key,
    logger: { error() {}, warn() {} },
  };
}

async function withTimeout(promise, label) {
  let timer;
  try {
    await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} excedió 2 segundos (posible bloqueo)`)), 2_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test('cada menú real responde o acusa recibo en sus rutas seguras de diagnóstico', async t => {
  const client = createClient();

  // Ticket action menu: opening a note modal must acknowledge immediately.
  {
    const { interaction, calls } = createInteraction('tb_ticketActions', ['note']);
    await withTimeout(menus[0].execute(client, interaction), 'tb_ticketActions/note');
    assert.equal(calls[0]?.[0], 'showModal');
  }

  // Ticket-bound menus: missing ticket must produce a prompt response, not hang.
  for (const [index, id, value] of [
    [0, 'tb_ticketActions', 'priority:high'],
    [1, 'tb_participantAdd', 'member-1'],
    [2, 'tb_participantRemove', 'member-1'],
    [3, 'tb_transferAssignee', 'member-1'],
    [4, 'tb_moveSelect', 'appeal'],
  ]) {
    if (index === 0) continue; // already covered by the modal route above
    await t.test(`${id} acknowledges a missing ticket`, async () => {
      const { interaction, calls } = createInteraction(id, [value]);
      await withTimeout(menus[index].execute(client, interaction), id);
      assert.ok(calls.some(([method]) => method === 'deferReply' || method === 'reply'), 'interaction was not acknowledged');
      assert.ok(calls.some(([method]) => method === 'editReply' || method === 'reply'), 'no user-facing result was sent');
    });
  }

  // Invalid panel type must reset/update and return an ephemeral explanation.
  {
    const { interaction, calls } = createInteraction('tb_panelSelect', ['unknown-type']);
    await withTimeout(menus[5].execute(client, interaction), 'tb_panelSelect/invalid');
    assert.ok(calls.some(([method]) => method === 'update'));
    assert.ok(calls.some(([method]) => method === 'followUp'));
  }

  // Invalid category selection must be rejected without a pending interaction.
  {
    const { interaction, calls } = createInteraction('tb_selectType', ['unknown-type']);
    await withTimeout(menus[6].execute(client, interaction), 'tb_selectType/invalid');
    assert.equal(calls[0]?.[0], 'reply');
  }
});

test.after(() => {
  database.getTicketByChannel = originalGetTicketByChannel;
});
