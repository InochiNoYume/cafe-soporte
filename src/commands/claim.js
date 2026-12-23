const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { performClaim } = require('../utils/ticketActions');
const { notifyTicketCreator } = require('../components/buttons/claimTicket');

module.exports = {
  data: new SlashCommandBuilder().setName('claim')
    .setDescription('[STAFF/SUPERVISOR] Reclama este ticket y asígnatelo.'),
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
      const ticket = await performClaim(
        client, channel, { channel_id: interaction.channelId }, interaction.user.id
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
