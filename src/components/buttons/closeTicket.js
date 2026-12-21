/**
 * Button: tb_close
 * Shows a reason modal (if configured) or closes the ticket immediately.
 */
const {
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ActionRowBuilder, MessageFlags,
} = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performClose } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_close',

  async execute(client, interaction) {
    const ticket = await getTicketByChannel(interaction.channelId);

    if (!ticket) {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }
    if (ticket.status !== 'open') {
      return interaction.reply({ content: client.t('messages.ticketAlreadyClosed'), flags: MessageFlags.Ephemeral });
    }

    const cfg = client.config.closeOption ?? {};

    if (cfg.whoCanCloseTicket === 'STAFFONLY' && !(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }

    // Show reason modal if configured — the modal submit handler will handle the close
    if (cfg.askReason) {
      const modal = new ModalBuilder()
        .setCustomId('tb_modalClose')
        .setTitle(client.t('modals.closeReason.title'));

      modal.addComponents(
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

    // Acknowledge before a cache-miss fetch so Discord's 3-second interaction
    // deadline cannot expire while the channel is being resolved.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    if (!channel) {
      return interaction.editReply({ content: client.t('messages.channelNotFound') });
    }

    try {
      const closed = await performClose(client, channel, ticket, interaction.user, null);
      await interaction.editReply({
        content: closed ? 'El ticket se cerró correctamente.' : client.t('messages.ticketAlreadyClosed'),
      }).catch(() => null);
    } catch (error) {
      client.logger.error(`[CloseButton] ${error.message}`);
      await interaction.editReply({ content: `No se pudo cerrar el ticket: ${error.message}` })
        .catch(() => null);
    }
  },
};
