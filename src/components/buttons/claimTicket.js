/**
 * Button: tb_claim
 */
const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performClaim } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_claim',

  async execute(client, interaction) {
    // Acknowledge before database or Discord API work to minimize perceived latency.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    if (ticket.claimed_by) {
      return interaction.editReply(client.t('messages.ticketAlreadyClaimed', { user: `<@${ticket.claimed_by}>` }));
    }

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
