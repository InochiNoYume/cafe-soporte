/**
 * Select Menu: tb_moveSelect
 * Handles the actual move after staff selected a target ticket type.
 */
const { MessageFlags } = require('discord.js');
const { performMove } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_moveSelect',

  async execute(client, interaction) {
    // The shared action validates the fresh ticket state and staff permission.
    // Acknowledge before any database or Discord REST work.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const newTypeCode = interaction.values?.[0];
    const newType = client.config.ticketTypes.find(type => type.codeName === newTypeCode);
    if (!newType || newType.enabled === false) {
      return interaction.editReply(client.t('messages.unknownTicketType'));
    }

    const channel = interaction.channel
      ?? await client.channels?.fetch?.(interaction.channelId)?.catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      // performMove re-reads the ticket, checks status/type and authorizes the
      // actor immediately before applying the type and permission changes.
      await performMove(client, channel, { channel_id: interaction.channelId }, newType, interaction.user);
      return interaction.editReply(client.t('messages.movedTo', { type: newType.name }));
    } catch (error) {
      client.logger.error('[Move] ', error);
      return interaction.editReply(`No se pudo cambiar el tipo: ${error.message}`);
    }
  },
};
