const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTicketButtons, buildClosedButtons } = require('../src/utils/ticketActions');

function client() {
  return {
    config: {
      claimOption: { claimButton: true },
      closeOption: { closeButton: true },
      reopenOption: { enabled: true, button: true },
      ticketTypes: [
        { codeName: 'support', enabled: true },
        { codeName: 'appeal', enabled: true },
      ],
    },
  };
}

function values(row) {
  return row.toJSON().components[0].options.map(option => option.value);
}

test('unclaimed ticket menu offers claim and operational actions with restrained symbols', () => {
  const row = buildTicketButtons(client(), false, { locked: 0 }).toJSON();
  const menu = row.components[0].options;
  const optionValues = menu.map(option => option.value);
  assert.ok(optionValues.includes('claim'));
  assert.ok(optionValues.includes('move'));
  assert.ok(optionValues.includes('close'));
  assert.ok(optionValues.includes('lock'));
  assert.ok(optionValues.includes('note'));
  assert.ok(optionValues.includes('participant:add'));
  assert.ok(optionValues.includes('participant:remove'));
  assert.ok(optionValues.includes('priority:urgent'));
  assert.ok(menu.length <= 25);
  const icons = Object.fromEntries(menu.map(option => [option.value, option.emoji?.name]));
  assert.equal(icons.claim, String.fromCodePoint(0x2795));
  assert.equal(icons['participant:remove'], String.fromCodePoint(0x2796));
  assert.equal(icons['priority:urgent'], String.fromCodePoint(0x2757));
  assert.equal(icons.close, String.fromCodePoint(0x2715));
});

test('claimed ticket menu offers release and transfer instead of claim', () => {
  const menu = values(buildTicketButtons(client(), true, { locked: 1 }));
  assert.ok(menu.includes('unclaim'));
  assert.ok(menu.includes('transfer'));
  assert.ok(!menu.includes('claim'));
  assert.ok(menu.includes('unlock'));
  assert.ok(menu.length <= 25);
});

test('closed ticket menu only offers configured reopen and delete actions', () => {
  const menu = values(buildClosedButtons(client()));
  assert.deepEqual(menu, ['reopen', 'delete']);
});

test('non-staff users can only use close/reopen when explicitly configured', () => {
  const { canUseTicketAction } = require('../src/components/menus/ticketActions');
  const client = {
    config: {
      closeOption: { whoCanCloseTicket: 'EVERYONE' },
      reopenOption: { whoCanReopen: 'STAFFONLY' },
    },
  };
  assert.equal(canUseTicketAction(client, { status: 'open' }, 'close', false), true);
  assert.equal(canUseTicketAction(client, { status: 'open' }, 'claim', false), false);
  assert.equal(canUseTicketAction(client, { status: 'closed' }, 'reopen', false), false);
  client.config.reopenOption.whoCanReopen = 'EVERYONE';
  assert.equal(canUseTicketAction(client, { status: 'closed' }, 'reopen', false), true);
  assert.equal(canUseTicketAction(client, { status: 'open' }, 'reopen', false), false);
  assert.equal(canUseTicketAction(client, { status: 'open' }, 'close', true), true);
});
