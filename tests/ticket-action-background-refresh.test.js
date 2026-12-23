const test = require('node:test');
const assert = require('node:assert/strict');
const { EmbedBuilder, OverwriteType } = require('discord.js');
const db = require('../src/database');
const { performClaim, performUnclaim, refreshTicketMessage, updateChannelTopic, withTicketActionLock } = require('../src/utils/ticketActions');

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

function setup({ slowPresentation = false, claimedBy = null } = {}) {
  const state = {
    id: 41, channel_id: 'ticket-41', creator_id: 'creator', type: 'support',
    status: 'open', claimed_by: claimedBy, priority: 'medium', locked: 0,
  };
  const original = {
    get: db.getTicketByChannel, claim: db.claimTicket, unclaim: db.unclaimTicket,
  };
  db.getTicketByChannel = async () => ({ ...state });
  db.claimTicket = async (_id, staffId) => { state.claimed_by = staffId; };
  db.unclaimTicket = async () => { state.claimed_by = null; };

  const topicGate = deferred();
  const editGate = deferred();
  const overwrites = new Map();
  const channel = {
    id: state.channel_id,
    guild: {
      roles: { cache: new Map() },
      members: { cache: new Map([['staff', { id: 'staff' }]]), fetch: async id => ({ id }) },
    },
    permissionOverwrites: {
      cache: overwrites,
      edit: async (id, permissions) => {
        overwrites.set(id, {
          id, type: id === 'staff' ? OverwriteType.Member : OverwriteType.Role,
          allow: { toArray: () => Object.keys(permissions).filter(key => permissions[key]) },
          deny: { toArray: () => Object.keys(permissions).filter(key => permissions[key] === false) },
        });
      },
      delete: async id => { overwrites.delete(id); },
    },
    setTopic: async () => slowPresentation ? topicGate.promise : undefined,
    messages: { cache: new Map(), fetch: async () => { throw new Error('unexpected history scan'); } },
  };
  const mainMessage = {
    embeds: [new EmbedBuilder().setDescription('**Prioridad:** Media')
      .addFields({ name: 'Usuario', value: '<@creator>' })],
    components: [],
    edit: async payload => {
      mainMessage.lastPayload = payload;
      return slowPresentation ? editGate.promise : mainMessage;
    },
  };
  const client = {
    user: { id: 'bot' }, ownerUserId: '', adminUserIds: new Set(),
    supervisorRoleIds: new Set(),
    config: { rolesWhoHaveAccessToTheTickets: [], ticketTypes: [],
      claimOption: { claimButton: true }, closeOption: { closeButton: true } },
    locale: { embeds: { ticketOpened: { description: '**Prioridad:** {priority}' } } },
    t: key => key === 'priorities.medium' ? 'Media' : key,
    ticketTypeOf: () => ({ codeName: 'support', name: 'Soporte', staffRoles: [] }),
    isStaffIn: async () => true, isStaff: () => false,
    isSupervisor: () => false, isAdminUser: () => false,
    logger: { info() {}, warn(...args) { console.error(...args); }, error() {} },
  };
  return {
    state, channel, mainMessage, client, topicGate, editGate,
    restore() {
      db.getTicketByChannel = original.get;
      db.claimTicket = original.claim;
      db.unclaimTicket = original.unclaim;
    },
  };
}

test('claim/release wait for presentation before the next action can mutate the same ticket', async t => {
  const f = setup({ slowPresentation: true, claimedBy: 'staff' });
  t.after(f.restore);
  let releaseFinished = false;
  const release = performUnclaim(f.client, f.channel, { ...f.state }, 'staff', f.mainMessage)
    .then(value => { releaseFinished = true; return value; });

  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.state.claimed_by, null);
  assert.equal(releaseFinished, false);

  let claimFinished = false;
  const claim = performClaim(f.client, f.channel, { ...f.state }, 'staff', f.mainMessage)
    .then(value => { claimFinished = true; return value; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(claimFinished, false);
  assert.equal(f.state.claimed_by, null);

  f.topicGate.resolve();
  await new Promise(resolve => setImmediate(resolve));
  f.editGate.resolve();

  const released = await release;
  const reclaimed = await claim;
  assert.equal(released.claimed_by, null);
  assert.equal(reclaimed.claimed_by, 'staff');
  assert.equal(f.state.claimed_by, 'staff');
  const claimedOptions = f.mainMessage.lastPayload.components[0].toJSON().components[0].options.map(option => option.value);
  assert.ok(claimedOptions.includes('unclaim'));
  assert.ok(!claimedOptions.includes('claim'));
});

test('claim → release → claim repeatedly leaves database and summary in claimed state', async t => {
  const f = setup();
  t.after(f.restore);
  const flushPresentation = () => new Promise(resolve => setImmediate(resolve));
  for (let i = 0; i < 3; i++) {
    const claimed = await performClaim(f.client, f.channel, { ...f.state }, 'staff', f.mainMessage);
    await flushPresentation();
    assert.equal(claimed.claimed_by, 'staff');
    assert.equal(f.state.claimed_by, 'staff');
    const claimedOptions = f.mainMessage.lastPayload.components[0].toJSON().components[0].options.map(option => option.value);
    assert.ok(claimedOptions.includes('unclaim'));
    assert.ok(!claimedOptions.includes('claim'));

    const released = await performUnclaim(f.client, f.channel, { ...f.state }, 'staff', f.mainMessage);
    await flushPresentation();
    assert.equal(released.claimed_by, null);
    assert.equal(f.state.claimed_by, null);
    const releasedOptions = f.mainMessage.lastPayload.components[0].toJSON().components[0].options.map(option => option.value);
    assert.ok(releasedOptions.includes('claim'));
    assert.ok(!releasedOptions.includes('unclaim'));
  }
  const finalClaim = await performClaim(f.client, f.channel, { ...f.state }, 'staff', f.mainMessage);
  await flushPresentation();
  assert.equal(finalClaim.claimed_by, 'staff');
  assert.equal(f.state.claimed_by, 'staff');
  const finalOptions = f.mainMessage.lastPayload.components[0].toJSON().components[0].options.map(option => option.value);
  assert.ok(finalOptions.includes('unclaim'));
  assert.ok(!finalOptions.includes('claim'));
});


test('follow-up actions wait for the previous action on the same ticket', async () => {
  const gate = deferred();
  const order = [];
  const first = withTicketActionLock('handoff-ticket', 'unclaim', async () => {
    order.push('unclaim-start');
    await gate.promise;
    order.push('unclaim-end');
  });
  await new Promise(resolve => setImmediate(resolve));

  let secondFinished = false;
  const second = withTicketActionLock('handoff-ticket', 'claim', async () => {
    order.push('claim-start');
    secondFinished = true;
    return 'claimed';
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(secondFinished, false);
  assert.deepEqual(order, ['unclaim-start']);

  gate.resolve();
  await first;
  assert.equal(await second, 'claimed');
  assert.deepEqual(order, ['unclaim-start', 'unclaim-end', 'claim-start']);
});

test('presentation refresh uses the caller committed state without another database read', async t => {
  const f = setup();
  t.after(f.restore);
  f.state.locked = 1;
  db.getTicketByChannel = async () => { throw new Error('presentation must not query SQLite'); };

  await refreshTicketMessage(
    f.channel,
    false,
    { ...f.state, locked: 1 },
    { locked: 1 },
    f.client,
    f.mainMessage,
  );

  const values = f.mainMessage.lastPayload.components[0].toJSON().components[0].options.map(option => option.value);
  assert.ok(values.includes('unlock'));
  assert.ok(!values.includes('lock'));
});


test('channel topic presentation uses committed ticket data without another SQLite read', async t => {
  const f = setup();
  t.after(f.restore);
  db.getTicketByChannel = async () => { throw new Error('topic presentation must not query SQLite'); };
  let savedTopic = null;
  f.channel.setTopic = async topic => { savedTopic = topic; };

  await updateChannelTopic(
    f.channel,
    { ...f.state, claimed_by: 'staff', priority: 'urgent' },
    {},
    { t: key => key === 'priorities.urgent' ? 'Urgente' : key, logger: { warn() {} } },
  );

  assert.equal(savedTopic, 'Urgente | ◇ Claimed by <@staff>');
  await updateChannelTopic(
    f.channel,
    { ...f.state, claimed_by: 'staff', priority: 'urgent' },
    { claimedBy: null, priority: 'low' },
    { t: key => key === 'priorities.low' ? 'Baja' : key, logger: { warn() {} } },
  );
  assert.equal(savedTopic, 'Baja');
});
