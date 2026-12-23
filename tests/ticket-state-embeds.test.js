const test = require('node:test');
const assert = require('node:assert/strict');
const { ticketClosedEmbed, ticketReopenedEmbed, ticketClosedDMEmbed, userStatsEmbed } = require('../src/utils/embeds');

function makeClient() {
  const translations = {
    'embeds.ticketClosed.title': 'Ticket cerrado',
    'embeds.ticketClosed.description': 'La solicitud se ha cerrado.\n**Motivo:** {reason}',
    'embeds.ticketReopened.title': 'Ticket reabierto',
    'embeds.ticketReopened.description': 'La solicitud vuelve a estar abierta. Puedes continuar la conversación en este canal.',
    'embeds.ticketClosedDM.title': 'Tu ticket ha sido cerrado',
    'embeds.ticketClosedDM.description': 'Tu ticket **#{count}** ({type}) fue cerrado por {closer}.\n**Motivo:** {reason}',
    'messages.noReasonGiven': 'Sin motivo indicado',
    'embeds.userStats.title': 'Estadísticas — {user}',
    'embeds.userStats.userSection': 'Como usuario',
    'embeds.userStats.opened': 'Tickets abiertos',
    'embeds.userStats.openNow': 'Abiertos ahora',
    'embeds.userStats.closedAsCreator': 'Cerrados',
    'embeds.userStats.favoriteType': 'Tipo frecuente',
    'embeds.userStats.avgRatingGiven': 'Valoración dada',
    'embeds.userStats.staffSection': 'Como staff',
  };
  return {
    config: { mainColor: '#B86B2B' },
    locale: { embeds: { userStats: {} } },
    t(key, vars = {}) {
      return (translations[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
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

test('weekly staff ranking uses real line breaks instead of visible backslash-n text', () => {
  const embed = userStatsEmbed(makeClient(), {
    username: 'Usuario',
    displayName: 'Usuario',
    displayAvatarURL: () => 'https://cdn.example/avatar.png',
  }, {
    ratingsGiven: null,
    ratingsGivenCount: 0,
    guildTotalTickets: 1,
    opened: 1,
    openNow: 0,
    closedAsCreator: 1,
    favoriteType: 'Consulta general',
    weeklyTopStaff: [
      { staff_id: 'staff-1', count: 2, avgRating: 5, ratingCount: 2 },
      { staff_id: 'staff-2', count: 1, avgRating: null, ratingCount: 0 },
    ],
    closedAsStaff: 0,
    claimed: 0,
  }).toJSON();

  const ranking = embed.fields.find(field => field.name === 'Clasificación semanal del equipo').value;
  assert.match(ranking, /\n/);
  assert.doesNotMatch(ranking, /\\n/);
});
