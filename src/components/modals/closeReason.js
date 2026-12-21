/**
 * Modal: tb_modalClose
 * Submitted when the user fills in the close-reason modal.
 */
const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performClose } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_modalClose',

  async execute(client, interaction) {
    const reason = interaction.fields.getTextInputValue('close_reason') || null;

    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket || ticket.status !== 'open') {
      return interaction.reply({ content: client.t('messages.ticketAlreadyClosed'), flags: MessageFlags.Ephemeral });
    }

    // The close button checked this before showing the modal; a modal submit is
    // its own interaction, so check it again.
    const whoCanClose = client.config.closeOption?.whoCanCloseTicket;
    if (whoCanClose === 'STAFFONLY' && !(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }

    // Acknowledge first; channel fetches can exceed Discord's 3-second deadline.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    if (!channel) {
      return interaction.editReply({ content: client.t('messages.channelNotFound') });
    }

    try {
      const closed = await performClose(client, channel, ticket, interaction.user, reason);
      await interaction.editReply({
        content: closed ? 'El ticket se cerró correctamente.' : client.t('messages.ticketAlreadyClosed'),
      }).catch(() => null);
    } catch (error) {
      client.logger.error(`[CloseModal] ${error.message}`);
      await interaction.editReply({
        content: `No se pudo cerrar el ticket: ${error.message}`,
      }).catch(() => null);
    }
  },
};
