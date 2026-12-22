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
  assert.equal(icons['priority:urgent'], String.fromCodePoint(0x1F534));
  assert.equal(icons.close, String.fromCodePoint(0x1F6AA));
  assert.equal(icons.move, String.fromCodePoint(0x1F500));
  assert.equal(icons.note, String.fromCodePoint(0x1F4DD));
  // Every option sent to Discord must use an emoji-presentation code point
  // from the explicitly reviewed allowlist; text-only symbols are not valid
  // emoji names for Discord select-menu options.
  const approvedEmoji = new Set([
    String.fromCodePoint(0x2795), String.fromCodePoint(0x2796),
    String.fromCodePoint(0x1F500), String.fromCodePoint(0x1F512),
    String.fromCodePoint(0x1F513), String.fromCodePoint(0x2B07, 0xFE0F),
    String.fromCodePoint(0x2B06, 0xFE0F), String.fromCodePoint(0x2757), String.fromCodePoint(0x1F7E2),
    String.fromCodePoint(0x1F7E1), String.fromCodePoint(0x1F7E0),
    String.fromCodePoint(0x1F534),
    String.fromCodePoint(0x1F4DD), String.fromCodePoint(0x1F6AA),
    String.fromCodePoint(0x1F501), String.fromCodePoint(0x1F5D1, 0xFE0F),
  ]);
  for (const option of menu) {
    assert.ok(option.emoji?.name, `missing emoji for ${option.value}`);
    assert.ok(approvedEmoji.has(option.emoji.name), `unapproved emoji for ${option.value}: ${option.emoji.name}`);
  }
});

test('claimed ticket menu offers release and transfer instead of claim', () => {
  const menu = values(buildTicketButtons(client(), true, { locked: 1 }));
  assert.ok(menu.includes('unclaim'));
  assert.ok(menu.includes('transfer'));
  assert.ok(!menu.includes('claim'));
  assert.ok(menu.includes('unlock'));
  assert.ok(menu.length <= 25);
});

test('closed ticket menu only offers configured reopen and delete actions with valid emoji', () => {
  const options = buildClosedButtons(client()).toJSON().components[0].options;
  assert.deepEqual(options.map(option => option.value), ['reopen', 'delete']);
  assert.equal(options[0].emoji.name, String.fromCodePoint(0x1F501));
  assert.equal(options[1].emoji.name, String.fromCodePoint(0x1F5D1, 0xFE0F));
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
