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
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const reason = interaction.fields.getTextInputValue('close_reason') || null;
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    // performClose valida el estado dentro de la transición protegida.

    const whoCanClose = client.config.closeOption?.whoCanCloseTicket;
    if (whoCanClose === 'STAFFONLY' &&
        !(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      const closed = await performClose(client, channel, ticket, interaction.user, reason, interaction.message ?? null);
      return interaction.editReply(closed ? 'El ticket se cerró correctamente.' : client.t('messages.ticketAlreadyClosed'));
    } catch (error) {
      client.logger.error(`[CloseModal] ${error.message}`);
      return interaction.editReply(`No se pudo cerrar el ticket: ${error.message}`);
    }
  },
};
