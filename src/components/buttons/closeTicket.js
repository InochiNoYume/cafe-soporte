/**
 * Button: tb_close
 * Shows a reason modal (if configured) or closes the ticket immediately.
 */
const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performClose } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_close',

  async execute(client, interaction) {
    const cfg = client.config.closeOption ?? {};

    // Showing the modal acknowledges this interaction. The submit handler
    // repeats every permission/state check before performing the close.
    if (cfg.askReason) {
      const modal = new ModalBuilder()
        .setCustomId('tb_modalClose')
        .setTitle(client.t('modals.closeReason.title'))
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('close_reason')
              .setLabel(client.t('modals.closeReason.label'))
              .setPlaceholder(client.t('modals.closeReason.placeholder'))
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(false)
              .setMaxLength(500)
          )
        );
      return interaction.showModal(modal);
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    if (cfg.whoCanCloseTicket === 'STAFFONLY' &&
        !(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      const closed = await performClose(client, channel, ticket, interaction.user, null, interaction.message ?? null);
      return interaction.editReply(closed ? 'El ticket se cerró correctamente.' : client.t('messages.ticketAlreadyClosed'));
    } catch (error) {
      client.logger.error(`[CloseButton] ${error.message}`);
      return interaction.editReply(`No se pudo cerrar el ticket: ${error.message}`);
    }
  },
};
