/**
 * Button: tb_claim
 */
const { MessageFlags, EmbedBuilder } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performClaim } = require('../../utils/ticketActions');

async function notifyTicketCreator(client, channel, ticket, staffId) {
  const embed = new EmbedBuilder()
    .setColor(parseInt(String(client.config.embedColors?.ticketOpened ?? client.config.mainColor ?? '#B86B2B').replace('#', ''), 16) || 0xB86B2B)
    .setTitle('Tu ticket fue asignado')
    .setDescription(`Un miembro del equipo, <@${staffId}>, se ha hecho responsable de tu solicitud.`)
    .setFooter({ text: `Café Soporte • Solicitud #${ticket.id}` });

  try {
    const creator = await client.users.fetch(ticket.creator_id);
    await creator.send({ embeds: [embed] });
    client.logger.info(`[Claim] DM de asignación enviado al creador del ticket #${ticket.id}.`);
    return 'dm';
  } catch (error) {
    client.logger.warn(`[Claim] No se pudo enviar DM al creador ${ticket.creator_id}: ${error.message}`);
  }

  try {
    await channel.send({
      content: `<@${ticket.creator_id}>`,
      embeds: [embed],
      allowedMentions: { users: [ticket.creator_id], parse: [], repliedUser: false },
    });
    client.logger.info(`[Claim] Aviso de asignación publicado en el ticket #${ticket.id}.`);
    return 'channel';
  } catch (error) {
    client.logger.warn(`[Claim] No se pudo publicar el aviso de asignación del ticket #${ticket.id}: ${error.message}`);
    return null;
  }
}

module.exports = {
  customId: 'tb_claim',

  async execute(client, interaction) {
    // Acknowledge before database or Discord API work to minimize perceived latency.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    if (ticket.claimed_by) {
      return interaction.editReply(client.t('messages.ticketAlreadyClaimed', { user: `<@${ticket.claimed_by}>` }));
    }

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    try {
      await performClaim(client, channel, ticket, interaction.user.id, interaction.message);
      // Do not hold the ticket action queue or the interaction open while a DM
      // is delivered. If DMs are closed, notify the creator in the ticket.
      void notifyTicketCreator(client, channel, ticket, interaction.user.id).catch(error =>
        client.logger.warn(`[Claim] Falló la notificación del creador: ${error.message}`)
      );
      await interaction.editReply(
        client.t('messages.ticketClaimed', { user: `<@${interaction.user.id}>` })
      );
    } catch (error) {
      client.logger.error(`[Claim] ${error.message}`);
      await interaction.editReply(`No se pudo reclamar el ticket: ${error.message}`);
    }
  },
};

module.exports.notifyTicketCreator = notifyTicketCreator;
