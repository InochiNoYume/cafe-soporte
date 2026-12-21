/**
 * Button: tb_claim
 */
const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performClaim } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_claim',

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
    if (ticket.claimed_by) {
      return interaction.reply({
        content: client.t('messages.ticketAlreadyClaimed', { user: `<@${ticket.claimed_by}>` }),
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    try {
      await performClaim(client, channel, ticket, interaction.user.id);
      await interaction.editReply(
        client.t('messages.ticketClaimed', { user: `<@${interaction.user.id}>` })
      );
    } catch (error) {
      client.logger.error(`[Claim] ${error.message}`);
      await interaction.editReply(`No se pudo reclamar el ticket: ${error.message}`);
    }
  },
};
