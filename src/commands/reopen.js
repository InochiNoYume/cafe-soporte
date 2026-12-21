const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { performReopen } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('reopen')
    .setDescription('[STAFF/SUPERVISOR] Reabre un ticket cerrado.'),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.editReply(client.t('messages.notATicket'));
    }

    const reopenCfg = client.config.reopenOption ?? {};
    if (!reopenCfg.enabled) {
      return interaction.editReply(client.t('messages.reopenDisabled'));
    }
    if (ticket.status !== 'closed') {
      return interaction.editReply(client.t('messages.ticketNotClosed'));
    }

    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) {
      return interaction.editReply({ content: client.t('messages.channelNotFound') });
    }

    try {
      await performReopen(client, channel, ticket, interaction.user);
      await interaction.editReply({ content: 'El ticket se reabrió correctamente.' }).catch(() => null);
    } catch (error) {
      client.logger.error(`[ReopenCommand] ${error.message}`);
      await interaction.editReply({ content: `No se pudo reabrir el ticket: ${error.message}` }).catch(() => null);
    }
  },
};
