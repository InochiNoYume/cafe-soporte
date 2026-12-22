const { EmbedBuilder } = require('discord.js');
const { parseColor } = require('./embeds');

const EVENT_LABELS = {
  opened: 'Ticket abierto',
  claimed: 'Ticket reclamado',
  unclaimed: 'Ticket liberado',
  transferred: 'Ticket transferido',
  priority: 'Prioridad modificada',
  locked: 'Ticket bloqueado',
  unlocked: 'Ticket desbloqueado',
  moved: 'Tipo de ticket cambiado',
  participant_added: 'Participante añadido',
  participant_removed: 'Participante retirado',
  reopened: 'Ticket reabierto',
  note_added: 'Nota interna añadida',
  rated: 'Valoración recibida',
  deleted: 'Ticket eliminado',
  renamed: 'Canal del ticket renombrado',
  auto_close_paused: 'Cierre automático pausado',
  auto_close_resumed: 'Cierre automático reanudado',
};

async function sendTicketEventLog(client, channel, ticket, event, actorId, details = {}) {
  if (!client?.config?.logs || !client.config.logsChannelId || !channel?.guild) return false;
  try {
    const logChannel = await channel.guild.channels.fetch(client.config.logsChannelId).catch(() => null);
    if (!logChannel?.isTextBased?.() || typeof logChannel.send !== 'function') {
      client.logger?.warn?.('[TicketLogs] El canal de logs no está disponible.');
      return false;
    }
    const embed = new EmbedBuilder()
      .setAuthor({ name: 'CAFETERÍA HUMILDE  /  REGISTRO DE ACTIVIDAD' })
      .setTitle(EVENT_LABELS[event] ?? 'Actividad del ticket')
      .setColor(parseColor(client.config.embedColors?.ticketLog ?? '#E89B42'))
      .addFields(
        { name: 'TICKET', value: `#${ticket?.id ?? '—'} · <#${channel.id}>`, inline: true },
        { name: 'SOLICITANTE', value: ticket?.creator_id ? `<@${ticket.creator_id}>` : 'No disponible', inline: true },
        { name: 'TIPO', value: String(ticket?.type ?? '—'), inline: true },
        { name: 'REALIZADO POR', value: actorId ? `<@${actorId}>` : 'Sistema', inline: true },
      )
      .setTimestamp();
    for (const [name, value] of Object.entries(details)) {
      if (value === null || value === undefined || value === '') continue;
      embed.addFields({ name: String(name).slice(0, 256), value: String(value).slice(0, 1024), inline: true });
    }
    await logChannel.send({ embeds: [embed], allowedMentions: { parse: [] } });
    return true;
  } catch (error) {
    client.logger?.warn?.(`[TicketLogs] No se pudo registrar ${event}: ${error.message}`);
    return false;
  }
}

module.exports = { sendTicketEventLog, EVENT_LABELS };
