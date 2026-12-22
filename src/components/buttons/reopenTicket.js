/**
 * Button: tb_reopen
 * Reopens a closed ticket from the closed-ticket message.
 */
const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performReopen } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_reopen',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));

    const reopenCfg = client.config.reopenOption ?? {};
    if (!reopenCfg.enabled) return interaction.editReply(client.t('messages.reopenDisabled'));
    if (ticket.status !== 'closed') return interaction.editReply(client.t('messages.ticketNotClosed'));

    if ((reopenCfg.whoCanReopen ?? 'STAFFONLY') === 'STAFFONLY' &&
        !(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      await performReopen(client, channel, ticket, interaction.user);
      // performReopen refreshes the persistent summary with the open-state menu.
      // Clearing this same message here races that refresh and removes the new menu.
      return interaction.editReply('El ticket se reabrió correctamente.');
    } catch (error) {
      client.logger.error(`[ReopenButton] ${error.message}`);
      return interaction.editReply(`No se pudo reabrir el ticket: ${error.message}`);
    }
  },
};
