const { MessageFlags } = require('discord.js');
const { performTransfer } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_transferAssignee',
  async execute(client, interaction) {
    // The shared transfer operation owns fresh-state, actor and target checks.
    // Acknowledge first so permission REST calls cannot expire the interaction.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const targetId = interaction.values?.[0];
    if (!targetId) return interaction.editReply('Selecciona a un miembro válido.');

    const channel = interaction.channel
      ?? await client.channels?.fetch?.(interaction.channelId)?.catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      await performTransfer(
        client,
        channel,
        { channel_id: interaction.channelId },
        targetId,
        interaction.user.id
      );
      return interaction.editReply(`El ticket fue transferido a <@${targetId}>.`);
    } catch (error) {
      client.logger.error('[TicketTransfer] ', error);
      return interaction.editReply(`No se pudo transferir el ticket: ${error.message}`);
    }
  },
};
