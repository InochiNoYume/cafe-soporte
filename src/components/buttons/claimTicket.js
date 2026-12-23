/** Button: tb_claim */
const { MessageFlags, EmbedBuilder } = require('discord.js');
const { performClaim } = require('../../utils/ticketActions');

async function notifyTicketCreator(client, channel, ticket, staffId) {
  if (!client.config.userNotifications?.enabled || !Number(ticket.notify_on_reply)) return null;
  const embed = new EmbedBuilder()
    .setColor(require('../../utils/embeds').parseColor(client.config.embedColors?.ticketOpened ?? client.config.mainColor ?? '#B86B2B'))
    .setTitle('Tu ticket fue asignado')
    .setDescription(`Un miembro del equipo, <@${staffId}>, se ha hecho responsable de tu solicitud.`)
    .setFooter({ text: `Cafetería Humilde • Solicitud #${ticket.id}` });
  try {
    const creator = await client.users.fetch(ticket.creator_id);
    await creator.send({ embeds: [embed] });
    client.logger.info(`[Claim] DM de asignación enviado al creador del ticket #${ticket.id} (notificaciones activadas).`);
    return 'dm';
  } catch (error) {
    client.logger.warn(`[Claim] No se pudo enviar DM al creador ${ticket.creator_id}: ${error.message}`);
    return null;
  }
}

module.exports = {
  customId: 'tb_claim',
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
      const ticket = await performClaim(
        client, channel, { channel_id: interaction.channelId }, interaction.user.id, interaction.message
      );
      void notifyTicketCreator(client, channel, ticket, interaction.user.id).catch(error =>
        client.logger.warn(`[Claim] Falló la notificación del creador: ${error.message}`));
      return interaction.editReply(client.t('messages.ticketClaimed', { user: `<@${interaction.user.id}>` }));
    } catch (error) {
      client.logger.error(`[Claim] ${error.stack ?? error.message}`);
      return interaction.editReply(`No se pudo reclamar el ticket: ${error.message}`);
    }
  },
};
module.exports.notifyTicketCreator = notifyTicketCreator;
