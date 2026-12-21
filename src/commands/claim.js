const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { performClaim } = require('../utils/ticketActions');
const { notifyTicketCreator } = require('../components/buttons/claimTicket');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('claim')
    .setDescription('[STAFF/SUPERVISOR] Reclama este ticket y asígnatelo.'),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.editReply(client.t('messages.notATicket'));
    }
    if (ticket.status !== 'open') {
      return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    }
    if (ticket.claimed_by) {
      return interaction.editReply(client.t('messages.ticketAlreadyClaimed', { user: `<@${ticket.claimed_by}>` }));
    }

    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    try {
      await performClaim(client, channel, ticket, interaction.user.id);
      void notifyTicketCreator(client, channel, ticket, interaction.user.id).catch(error =>
        client.logger.warn(`[Claim] Falló la notificación del creador: ${error.message}`)
      );
      await interaction.editReply(client.t('messages.ticketClaimed', { user: `<@${interaction.user.id}>` }));
    } catch (error) {
      client.logger.error('[Claim] ', error);
      await interaction.editReply(`No se pudo reclamar el ticket: ${error.message}`);
    }
  },
};
