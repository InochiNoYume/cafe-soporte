/**
 * Button: tb_unclaim
 */
const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performUnclaim } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_unclaim',

  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }
    if (ticket.status !== 'open') {
      return interaction.reply({ content: client.t('messages.ticketAlreadyClosed'), flags: MessageFlags.Ephemeral });
    }
    if (!ticket.claimed_by) {
      return interaction.reply({ content: client.t('messages.notClaimed'), flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    try {
      await performUnclaim(client, channel, ticket);
      await interaction.editReply(
        client.t('messages.ticketUnclaimed', { user: `<@${interaction.user.id}>` })
      );
    } catch (error) {
      client.logger.error(`[Unclaim] ${error.message}`);
      await interaction.editReply(`No se pudo liberar el ticket: ${error.message}`);
    }
  },
};
