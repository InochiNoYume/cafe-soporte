const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { performUnclaim } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder().setName('unclaim')
    .setDescription('[STAFF/SUPERVISOR] Libera un ticket que tienes asignado.'),
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const ticket = await getTicketByChannel(interaction.channelId);
      if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
      if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) return interaction.editReply(client.t('messages.onlyStaff'));
      if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
      if (!ticket.claimed_by) return interaction.editReply(client.t('messages.notClaimed'));
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
      await performUnclaim(client, channel, ticket, interaction.user.id);
      return interaction.editReply(client.t('messages.ticketUnclaimed', { user: `<@${interaction.user.id}>` }));
    } catch (error) {
      client.logger.error(`[Unclaim] ${error.stack ?? error.message}`);
      return interaction.editReply(`No se pudo liberar el ticket: ${error.message}`);
    }
  },
};
