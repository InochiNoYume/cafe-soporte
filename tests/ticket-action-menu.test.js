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

test('unclaimed ticket menu offers claim and operational actions', () => {
  const menu = values(buildTicketButtons(client(), false, { locked: 0 }));
  assert.ok(menu.includes('claim'));
  assert.ok(menu.includes('move'));
  assert.ok(menu.includes('close'));
  assert.ok(menu.includes('lock'));
  assert.ok(menu.includes('note'));
  assert.ok(menu.includes('participant:add'));
  assert.ok(menu.includes('participant:remove'));
  assert.ok(menu.includes('priority:urgent'));
  assert.ok(menu.length <= 25);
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
