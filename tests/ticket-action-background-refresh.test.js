const test = require('node:test');
const assert = require('node:assert/strict');
const { EmbedBuilder } = require('discord.js');
const db = require('../src/database');
const { performUnclaim, withTicketActionLock } = require('../src/utils/ticketActions');

test('release returns after permissions and database commit without waiting for topic/embed REST updates', async t => {
  const originalGet = db.getTicketByChannel;
  const originalUnclaim = db.unclaimTicket;
  t.after(() => {
    db.getTicketByChannel = originalGet;
    db.unclaimTicket = originalUnclaim;
  });

  const ticket = {
    id: 41,
    channel_id: 'ticket-41',
    creator_id: 'creator',
    type: 'support',
    status: 'open',
    claimed_by: 'staff',
    priority: 'medium',
    locked: 0,
  };
  db.getTicketByChannel = async () => ({ ...ticket });
  db.unclaimTicket = async () => ({ changes: 1 });

  const never = new Promise(() => {});
  const channel = {
    id: ticket.channel_id,
    guild: {
      roles: { cache: new Map() },
      members: { cache: new Map([['staff', { id: 'staff' }]]) },
    },
    permissionOverwrites: { cache: new Map() },
    setTopic: () => never,
    messages: { cache: new Map(), fetch: () => never },
  };
  const mainMessage = {
    embeds: [new EmbedBuilder().setDescription('**Prioridad:** Media').addFields({ name: 'Usuario', value: '<@creator>' })],
    components: [],
    edit: () => never,
  };
  const client = {
    user: { id: 'bot' },
    config: { rolesWhoHaveAccessToTheTickets: [], ticketTypes: [], claimOption: { claimButton: true }, closeOption: { closeButton: true } },
    supervisorRoleIds: new Set(),
    ownerUserId: '',
    adminUserIds: new Set(),
    locale: { embeds: { ticketOpened: { description: '**Prioridad:** {priority}' } } },
    t: key => key === 'priorities.medium' ? 'Media' : key,
    ticketTypeOf: () => null,
    isStaffIn: async () => true,
    isStaff: () => false,
    isSupervisor: () => false,
    isAdminUser: () => false,
    logger: { info() {}, warn() {}, error() {} },
  };

  const updated = await performUnclaim(client, channel, ticket, 'staff', mainMessage);
  assert.equal(updated.claimed_by, null);

  // The presentation REST promises above are intentionally unresolved. The
  // release must still return and free the ticket guard for the next action.
  assert.equal(await withTicketActionLock(channel.id, 'claim', async () => 'next action can start'), 'next action can start');
});
