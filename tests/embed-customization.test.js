const test = require('node:test');
const assert = require('node:assert/strict');
const { panelEmbed, ticketOpenedEmbed, parseColor } = require('../src/utils/embeds');

function client(config = {}) {
  return {
    config: { mainColor: '#D98BB8', ...config },
    t: key => ({
      'embeds.panel.title': 'Default panel',
      'embeds.panel.description': 'Default description',
      'embeds.panel.footer': 'Default footer',
      'embeds.ticketOpened.title': 'Default ticket',
      'embeds.ticketOpened.description': '{user} · {type} · {priority}',
    })[key] ?? key,
  };
}

test('panel embed uses configured title, description, footer and color', () => {
  const embed = panelEmbed(client({
    embedText: { panelTitle: 'Centro de ayuda', panelDescription: 'Abre tu consulta', panelFooter: 'Cafetería Humilde' },
    embedColors: { panel: '#123456' },
  })).toJSON();

  assert.equal(embed.title, 'Centro de ayuda');
  assert.ok(embed.description.includes('Abre tu consulta'));
  assert.ok(embed.footer.text.startsWith('Cafetería Humilde'));
  assert.equal(embed.description.includes('MSK Ticket Bot by MSK Scripts'), false);
  assert.equal(embed.description.includes('github.com/MSK-Scripts/discord_ticketbot'), false);
  assert.equal(embed.footer.text.includes('MSK Ticket Bot by MSK Scripts'), false);
  assert.equal(embed.color, 0x123456);
});

test('ticket opened embed expands configured variables and uses its custom color', () => {
  const embed = ticketOpenedEmbed(client({
    embedText: {
      ticketOpenedTitle: 'Solicitud #{count}',
      ticketOpenedDescription: 'Hola {user}, tipo {type}, prioridad {priority}',
      ticketOpenedFooter: 'Caso {count} · {type}',
    },
    embedColors: { ticketOpened: '#654321' },
  }), {
    user: { id: '123456789012345678', username: 'Ino' },
    ticketType: { name: 'Soporte', color: '', questions: [], customDescription: '' },
    priority: 'high',
    count: 7,
    answers: [],
  }).toJSON();

  assert.equal(embed.title, 'Solicitud #7');
  assert.match(embed.description, /<@123456789012345678>/);
  assert.match(embed.description, /Soporte/);
  assert.equal(embed.footer.text, 'Caso 7 · Soporte');
  assert.equal(embed.color, 0x654321);
});

test('three-digit hex colors are expanded correctly', () => {
  assert.equal(parseColor('#abc'), 0xaabbcc);
});
