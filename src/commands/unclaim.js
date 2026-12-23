const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { performUnclaim } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder().setName('unclaim')
    .setDescription('[STAFF/SUPERVISOR] Libera un ticket que tienes asignado.'),
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
      await performUnclaim(
        client, channel, { channel_id: interaction.channelId }, interaction.user.id
      );
      return interaction.editReply(client.t('messages.ticketUnclaimed', { user: `<@${interaction.user.id}>` }));
    } catch (error) {
      client.logger.error(`[Unclaim] ${error.stack ?? error.message}`);
      return interaction.editReply(`No se pudo liberar el ticket: ${error.message}`);
    }
  },
};
