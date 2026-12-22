const { EmbedBuilder } = require('discord.js');

const CAFE_BROWN_PALETTE = new Set([
  '#FFF7E6', '#F7D08A', '#F2B857', '#E89B42', '#E09A48',
  '#B86B2B', '#6E473B', '#5C3824', '#3B2216',
]);

function parseColor(hex) {
  const raw = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
  const normalized = raw.length === 3 ? raw.split('').map(char => char + char).join('') : raw;
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return 0xB86B2B;
  const value = `#${normalized.toUpperCase()}`;
  return CAFE_BROWN_PALETTE.has(value) ? parseInt(normalized, 16) : 0xB86B2B;
}
function configuredText(client, key, fallback, vars = {}) {
  const raw = client.config.embedText?.[key];
  let value = typeof raw === 'string' && raw.trim() ? raw.trim() : fallback;
  for (const [name, replacement] of Object.entries(vars)) {
    value = value.replaceAll(`{${name}}`, String(replacement));
  }
  return value;
}

function configuredColor(client, key, fallback) {
  const value = client.config.embedColors?.[key];
  return parseColor(typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : fallback);
}

function formatDuration(ms) {
  if (!ms || ms < 0) return '—';
  const totalSeconds = Math.floor(ms / 1000);
  const days    = Math.floor(totalSeconds / 86400);
  const hours   = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const parts   = [];
  if (days)    parts.push(`${days}d`);
  if (hours)   parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  return parts.length ? parts.join(' ') : '<1m';
}

function panelEmbed(client) {
  const description = configuredText(
    client,
    'panelDescription',
    'Bienvenido al centro de atención de **Cafetería Humilde**. Selecciona el motivo de tu solicitud en el menú inferior y completa el formulario correspondiente. Nuestro equipo recibirá la información para atenderte.'
  );
  const footer = configuredText(
    client,
    'panelFooter',
    'CAFETERÍA HUMILDE  •  Atención privada de Café Soporte'
  );
  const embed = new EmbedBuilder()
    .setAuthor({ name: 'CAFETERÍA HUMILDE  /  CENTRO DE ATENCIÓN' })
    .setTitle(configuredText(client, 'panelTitle', '¿En qué podemos ayudarte?'))
    .setDescription(`${description}\n\nSelecciona una opción en el menú inferior para iniciar tu solicitud.`)
    .setColor(configuredColor(client, 'panel', client.config.mainColor))
    .setFooter({ text: footer })
    .setTimestamp();

  const types = (client.config.ticketTypes ?? []).filter(type => type.enabled !== false).slice(0, 20);
  if (types.length) {
    embed.addFields({
      name: 'TIPOS DE SOLICITUD',
      value: 'Cada opción dirige tu consulta al equipo correspondiente.',
      inline: false,
    });
    embed.addFields(types.map((type, index) => ({
      name: `${String(index + 1).padStart(2, '0')}  /  ${String(type.name || 'Solicitud').slice(0, 230)}`,
      value: String(type.description || 'Abre una solicitud para recibir atención.').slice(0, 1024),
      inline: false,
    })));
  }

  embed.addFields(
    {
      name: 'PROCESO DE ATENCIÓN',
      value: '01  Selecciona el tipo de solicitud.\n02  Completa el formulario, si corresponde.\n03  Continúa la conversación en tu canal privado.',
      inline: false,
    },
    {
      name: 'PRIVACIDAD',
      value: 'El contenido será visible únicamente para ti y el personal autorizado. No compartas contraseñas ni información sensible.',
      inline: false,
    },
  );

  return embed;
}

function panelAttributionEmbed(client) {
  return new EmbedBuilder()
    .setAuthor({ name: 'CAFÉ SOPORTE  /  INFORMACIÓN DEL SOFTWARE' })
    .setTitle('Motor de tickets')
    .setDescription('Este sistema utiliza **MSK Ticket Bot by MSK Scripts**. Se conserva este aviso de atribución y los enlaces al proyecto original y al sitio oficial.')
    .setColor(configuredColor(client, 'panel', client.config.mainColor))
    .addFields(
      { name: 'PROYECTO ORIGINAL', value: '[MSK Ticket Bot by MSK Scripts](https://github.com/MSK-Scripts/discord_ticketbot)', inline: true },
      { name: 'SITIO OFICIAL', value: '[MSK Scripts](https://www.msk-scripts.de/ticketbot)', inline: true },
    )
    .setFooter({ text: 'Atribución del software · Café Soporte' })
    .setTimestamp();
}

function ticketOpenedEmbed(client, { user, ticketType, priority, count, answers }) {
  const priorityEmoji = ({ low: '🟢', medium: '🟡', high: '🟠', urgent: '🔴' })[priority] ?? '🟡';
  const priorityLabel = `${priorityEmoji} ${client.t(`priorities.${priority}`)}`;

  let description = configuredText(client, 'ticketOpenedDescription', client.t('embeds.ticketOpened.description'), {
    user: `<@${user.id}>`, type: ticketType.name, priority: priorityLabel,
  });

  // Type and priority are displayed once in the structured metadata fields.
  // Remove legacy description lines so they are not repeated in the same embed.
  description = description
    .split('\n')
    .filter(line => !/^\s*\*\*(?:tipo|type|prioridad|priority):\*\*\s*/i.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const customDesc  = ticketType.customDescription?.trim();
  const hasAnswers  = ticketType.questions?.length > 0 && answers.length > 0;
  const hasReasonRefs = customDesc ? /REASON\d+/.test(customDesc) : false;

  if (customDesc) {
    if (hasAnswers && hasReasonRefs) {
      // Questions are defined → show only the intro text from customDescription,
      // strip lines that contain REASON placeholders to avoid duplicate display.
      // The answers will appear below as named fields using the question labels.
      const introText = customDesc
        .split('\n')
        .filter(line => !/REASON\d+/.test(line))
        .join('\n')
        .trim();

      if (introText) {
        const substituted = introText
          .replace(/USERNAME/g,    user.username)
          .replace(/USERID/g,      user.id)
          .replace(/TICKETCOUNT/g, String(count));
        description += `\n\n${substituted}`;
      }
    } else {
      // No questions defined → substitute REASON placeholders directly in the description
      let custom = customDesc
        .replace(/USERNAME/g,    user.username)
        .replace(/USERID/g,      user.id)
        .replace(/TICKETCOUNT/g, String(count));
      answers.forEach((ans, i) => {
        custom = custom.replace(new RegExp(`REASON${i + 1}`, 'g'), ans || '—');
      });
      description += `\n\n${custom}`;
    }
  }

  const embed = new EmbedBuilder()
    .setAuthor({ name: 'CAFETERÍA HUMILDE  /  REGISTRO DE SOLICITUD' })
    .setTitle(configuredText(client, 'ticketOpenedTitle', client.t('embeds.ticketOpened.title'), { count, type: ticketType.name }))
    .setDescription(description)
    .setColor(configuredColor(client, 'ticketOpened', ticketType.color || client.config.mainColor))
    .setTimestamp()
    .setFooter({ text: configuredText(client, 'ticketOpenedFooter', `SOLICITUD #${count}  ·  ${ticketType.name}`, { count, type: ticketType.name }) });

  if (typeof user.displayAvatarURL === 'function') {
    embed.setThumbnail(user.displayAvatarURL({ extension: 'png', size: 128 }));
  }

  // Keep the operational details in a compact, consistent metadata row.
  embed.addFields(
    { name: 'SOLICITANTE', value: `<@${user.id}>`, inline: true },
    { name: 'RESPONSABLE', value: 'Sin asignar', inline: true },
    { name: 'ESTADO', value: 'ABIERTO', inline: true },
    { name: 'PRIORIDAD', value: priorityLabel, inline: true },
  );

  return embed;
}

/**
 * Keeps form answers in a separate embed so the ticket summary and all answers
 * stay below Discord's 6,000-character per-embed limit, even with five long
 * modal answers and a custom description.
 */
function ticketAnswersEmbed(client, { ticketType, answers, count }) {
  const answerValues = Array.isArray(answers) ? answers : [];
  const fields = (ticketType.questions ?? []).slice(0, 5)
    .map((question, index) => ({
      name: String(question.label).slice(0, 256),
      value: String(answerValues[index] ?? '').slice(0, 1024),
      inline: false,
    }))
    .filter(field => field.value.length > 0);

  if (fields.length === 0) return null;

  return new EmbedBuilder()
    .setAuthor({ name: 'CAFETERÍA HUMILDE  /  DETALLES DE LA SOLICITUD' })
    .setTitle('Respuestas del formulario')
    .setDescription('Información proporcionada al crear el ticket.')
    .setColor(configuredColor(client, 'ticketOpened', ticketType.color || client.config.mainColor))
    .addFields(fields)
    .setFooter({ text: `SOLICITUD #${count}  ·  RESPUESTAS` });
}

function ticketClosedEmbed(client, { closer, reason }) {
  return new EmbedBuilder()
    .setAuthor({ name: 'CAFETERÍA HUMILDE  /  ESTADO DE SOLICITUD' })
    .setTitle(configuredText(client, 'ticketClosedTitle', client.t('embeds.ticketClosed.title')))
    .setDescription(configuredText(client, 'ticketClosedDescription', client.t('embeds.ticketClosed.description', { closer: `<@${closer.id}>`, reason: reason || client.t('messages.noReasonGiven') }), { closer: `<@${closer.id}>`, reason: reason || client.t('messages.noReasonGiven') }))
    .addFields({ name: 'ESTADO', value: 'CERRADO', inline: true }, { name: 'CERRADO POR', value: `<@${closer.id}>`, inline: true })
    .setColor(configuredColor(client, 'ticketClosed', '#6E473B'))
    .setFooter({ text: 'Cafetería Humilde  ·  Atención gestionada por Café Soporte' })
    .setTimestamp();
}

function ticketReopenedEmbed(client, { reopener }) {
  return new EmbedBuilder()
    .setAuthor({ name: 'CAFETERÍA HUMILDE  /  ESTADO DE SOLICITUD' })
    .setTitle(configuredText(client, 'ticketReopenedTitle', client.t('embeds.ticketReopened.title')))
    .setDescription(configuredText(client, 'ticketReopenedDescription', client.t('embeds.ticketReopened.description', { reopener: `<@${reopener.id}>` }), { reopener: `<@${reopener.id}>` }))
    .addFields({ name: 'ESTADO', value: 'REABIERTO', inline: true }, { name: 'REABIERTO POR', value: `<@${reopener.id}>`, inline: true })
    .setColor(configuredColor(client, 'ticketReopened', '#B86B2B'))
    .setFooter({ text: 'Cafetería Humilde  ·  Atención gestionada por Café Soporte' })
    .setTimestamp();
}

function ticketClosedDMEmbed(client, { count, type, closer, reason, transcriptUrl }) {
  const embed = new EmbedBuilder()
    .setTitle(configuredText(client, 'ticketClosedDMTitle', client.t('embeds.ticketClosedDM.title'), { count: String(count), type }))
    .setDescription(configuredText(client, 'ticketClosedDMDescription', client.t('embeds.ticketClosedDM.description', { count: String(count), type, closer: `<@${closer.id}>`, reason: reason || client.t('messages.noReasonGiven') }), { count: String(count), type, closer: `<@${closer.id}>`, reason: reason || client.t('messages.noReasonGiven') }))
    .setColor(configuredColor(client, 'ticketClosedDM', '#6E473B'))
    .setTimestamp();

  if (transcriptUrl) {
    const e = client.locale.embeds?.ticketClosedDM ?? {};
    embed.addFields({
      name:  `▤ ${e.transcript ?? 'Transcript'}`,
      value: `[${e.transcriptLink ?? 'Open'}](${transcriptUrl})`,
      inline: true,
    });
  }
  return embed;
}

function ticketLogEmbed(client, { ticket, closer, reason, duration, transcriptUrl }) {
  const f = client.locale.embeds?.ticketLog?.fields ?? {};
  const embed = new EmbedBuilder()
    .setTitle(configuredText(client, 'ticketLogTitle', client.t('embeds.ticketLog.title', { count: String(ticket.id) }), { count: String(ticket.id) }))
    .setColor(configuredColor(client, 'ticketLog', '#E89B42'))
    .setTimestamp()
    .addFields(
      { name: f.type    ?? 'Type',       value: ticket.type,               inline: true },
      { name: f.creator ?? 'Created by', value: `<@${ticket.creator_id}>`, inline: true },
      { name: f.closer  ?? 'Closed by',  value: `<@${closer.id}>`,         inline: true },
    );

  if (ticket.claimed_by) {
    embed.addFields({ name: f.claimed ?? 'Claimed by', value: `<@${ticket.claimed_by}>`, inline: true });
  }

  embed.addFields(
    { name: f.reason   ?? 'Reason',    value: reason || client.t('messages.noReasonGiven'), inline: false },
    { name: f.duration ?? 'Duration',  value: formatDuration(duration),         inline: true  },
    { name: f.messages ?? 'Messages',  value: String(ticket.message_count ?? 0), inline: true },
  );

  if (transcriptUrl) {
    embed.addFields({
      name:  `▤ ${f.transcript ?? 'Transcript'}`,
      value: `[${client.locale.embeds?.ticketLog?.transcriptLink ?? 'Open'}](${transcriptUrl})`,
      inline: true,
    });
  }
  return embed;
}

function ratingRequestEmbed(client, { count }) {
  return new EmbedBuilder()
    .setTitle(configuredText(client, 'ratingRequestTitle', client.t('embeds.ratingRequest.title'), { count: String(count) }))
    .setDescription(configuredText(client, 'ratingRequestDescription', client.t('embeds.ratingRequest.description', { count: String(count) }), { count: String(count) }))
    .setColor(configuredColor(client, 'ratingRequest', '#F2B857'))
    .setTimestamp();
}

/** Posted into the log channel when a newer release exists on GitHub. */
function updateAvailableEmbed(client, { current, latest, url }) {
  return new EmbedBuilder()
    .setTitle(configuredText(client, 'updateAvailableTitle', client.t('embeds.updateAvailable.title')))
    .setDescription(configuredText(client, 'updateAvailableDescription', client.t('embeds.updateAvailable.description')))
    .addFields(
      { name: client.t('embeds.updateAvailable.currentField'), value: `v${current}`, inline: true },
      { name: client.t('embeds.updateAvailable.latestField'),  value: `v${latest}`,  inline: true },
      { name: client.t('embeds.updateAvailable.howToField'),   value: client.t('embeds.updateAvailable.howToValue'), inline: false },
    )
    .setURL(url || null)
    .setColor(configuredColor(client, 'updateAvailable', '#B86B2B'))
    .setTimestamp();
}

function statsEmbed(client, stats) {
  const f = client.locale.embeds?.stats?.fields ?? {};

  const avgRatingStr = stats.avgRating != null ? `${Number(stats.avgRating).toFixed(1)}/5` : '—';
  const topStaffStr  = stats.topStaff.length > 0
    ? stats.topStaff.map((s, i) => `${i + 1}. <@${s.closed_by}> (${s.count})`).join('\n')
    : '—';

  return new EmbedBuilder()
    .setTitle(configuredText(client, 'statsTitle', client.t('embeds.stats.title')))
    .setColor(configuredColor(client, 'stats', client.config.mainColor))
    .setTimestamp()
    .addFields(
      { name: f.totalTickets  ?? 'Gesamt',     value: String(stats.total),               inline: true },
      { name: f.openTickets   ?? 'Offen',       value: String(stats.open),                inline: true },
      { name: f.closedTickets ?? 'Geschlossen', value: String(stats.closed),              inline: true },
      { name: f.slaBreaches ?? 'SLA vencidos', value: String(stats.slaBreaches ?? 0), inline: true },
      { name: f.avgRating     ?? 'Ø Bewertung', value: avgRatingStr,                      inline: true },
      { name: f.avgDuration   ?? 'Ø Dauer',     value: formatDuration(stats.avgDuration), inline: true },
      { name: f.topStaff      ?? 'Top Staff',   value: topStaffStr,                       inline: false },
    );
}

function userStatsEmbed(client, user, stats) {
  const embed = new EmbedBuilder()
    .setTitle(configuredText(client, 'userStatsTitle', client.t('embeds.userStats.title', { user: user.displayName ?? user.username }), { user: user.displayName ?? user.username }))
    .setThumbnail(user.displayAvatarURL({ extension: 'png', size: 64 }))
    .setColor(configuredColor(client, 'userStats', client.config.mainColor))
    .setTimestamp();

  const avgRatingGiven = stats.ratingsGiven != null
    ? `${Number(stats.ratingsGiven).toFixed(1)}/5 (${stats.ratingsGivenCount}x)`
    : '—';

  embed.addFields(
    { name: '\u200b',                  value: client.t('embeds.userStats.userSection'), inline: false },
    { name: 'Tickets totales del servidor', value: String(stats.guildTotalTickets ?? 0), inline: true },
    { name: client.t('embeds.userStats.opened'), value: String(stats.opened), inline: true },
    { name: client.t('embeds.userStats.openNow'),         value: String(stats.openNow),         inline: true  },
    { name: client.t('embeds.userStats.closedAsCreator'), value: String(stats.closedAsCreator), inline: true  },
    { name: client.t('embeds.userStats.favoriteType'),    value: stats.favoriteType ?? '—',     inline: true  },
    { name: client.t('embeds.userStats.avgRatingGiven'),  value: avgRatingGiven,                inline: true  },
  );

  const weeklyRanking = (stats.weeklyTopStaff ?? []).length
    ? stats.weeklyTopStaff.map((staff, index) => `${index + 1}. <@${staff.staff_id}> — ${staff.count} resueltos · ${staff.avgRating != null ? `${Number(staff.avgRating).toFixed(1)}/5` : 'Sin valoraciones'} (${staff.ratingCount ?? 0})`).join('\\n')
    : 'Aún no hay tickets resueltos esta semana.';
  embed.addFields({ name: 'Clasificación semanal del equipo', value: weeklyRanking, inline: false });

  const hasStaffActivity = stats.closedAsStaff > 0 || stats.claimed > 0;
  if (hasStaffActivity) {
    const avgStaffRating = stats.staffRating != null
      ? `${Number(stats.staffRating).toFixed(1)}/5 (${stats.staffRatingCount}x)`
      : '—';

    embed.addFields(
      { name: '\u200b',                   value: client.t('embeds.userStats.staffSection'), inline: false },
      { name: 'Tickets resueltos (total)', value: String(stats.totalResolved ?? stats.closedAsStaff), inline: true },
      { name: 'Tickets resueltos esta semana', value: String(stats.weeklyResolved ?? 0), inline: true },
      { name: 'Tickets reclamados', value: String(stats.claimed), inline: true },
      { name: 'Valoración media recibida', value: avgStaffRating, inline: true },
    );
  }

  return embed;
}

module.exports = {
  parseColor,
  formatDuration,
  panelEmbed,
  panelAttributionEmbed,
  ticketOpenedEmbed,
  ticketAnswersEmbed,
  ticketClosedEmbed,
  ticketClosedDMEmbed,
  ticketReopenedEmbed,
  ticketLogEmbed,
  ratingRequestEmbed,
  updateAvailableEmbed,
  statsEmbed,
  userStatsEmbed,
};
