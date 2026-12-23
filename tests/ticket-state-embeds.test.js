const test = require('node:test');
const assert = require('node:assert/strict');
const { ticketClosedEmbed, ticketReopenedEmbed, ticketClosedDMEmbed } = require('../src/utils/embeds');

function makeClient() {
  const translations = {
    'embeds.ticketClosed.title': 'Ticket cerrado',
    'embeds.ticketClosed.description': 'La solicitud se ha cerrado.\\n**Motivo:** {reason}',
    'embeds.ticketReopened.title': 'Ticket reabierto',
    'embeds.ticketReopened.description': 'La solicitud vuelve a estar abierta. Puedes continuar la conversación en este canal.',
    'embeds.ticketClosedDM.title': 'Tu ticket ha sido cerrado',
    'embeds.ticketClosedDM.description': 'Tu ticket **#{count}** ({type}) fue cerrado por {closer}.\\n**Motivo:** {reason}',
    'messages.noReasonGiven': 'Sin motivo indicado',
  };
  return {
    config: { mainColor: '#B86B2B' },
    t(key, vars = {}) {
      return (translations[key] ?? key).replace(/\\{(\\w+)\\}/g, (_, name) => String(vars[name] ?? ''));
    },
  };
}

test('closed fallback embed keeps the description concise and does not repeat the closer', () => {
  const embed = ticketClosedEmbed(makeClient(), {
    closer: { id: 'closer-id' },
    reason: 'Solicitud resuelta',
  }).toJSON();

  assert.equal(embed.title, 'Ticket cerrado');
  assert.match(embed.description, /Solicitud resuelta/);
  assert.doesNotMatch(embed.description, /closer-id/);
  assert.equal(embed.fields.filter(field => field.name === 'CERRADO POR').length, 1);
  assert.equal(embed.fields.find(field => field.name === 'ESTADO').value, 'CERRADO');
});

test('reopened fallback embed explains the new state without repeating the reopener', () => {
  const embed = ticketReopenedEmbed(makeClient(), {
    reopener: { id: 'staff-id' },
  }).toJSON();

  assert.equal(embed.title, 'Ticket reabierto');
  assert.match(embed.description, /vuelve a estar abierta/);
  assert.doesNotMatch(embed.description, /staff-id/);
  assert.equal(embed.fields.filter(field => field.name === 'REABIERTO POR').length, 1);
  assert.equal(embed.fields.find(field => field.name === 'ESTADO').value, 'REABIERTO');
});

test('close DM keeps closer and reason in one description without duplicate metadata fields', () => {
  const embed = ticketClosedDMEmbed(makeClient(), {
    count: 12,
    type: 'Consulta general',
    closer: { id: 'closer-id' },
    reason: 'Resuelto',
    transcriptUrl: null,
  }).toJSON();

  assert.match(embed.description, /closer-id/);
  assert.match(embed.description, /Resuelto/);
  assert.equal(embed.fields?.length ?? 0, 0);
});
