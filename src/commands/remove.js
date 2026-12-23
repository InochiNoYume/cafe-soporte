const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { removeTicketParticipant } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('remove')
    .setDescription('[STAFF/SUPERVISOR] Quita a una persona del ticket.')
    .addUserOption(opt =>
      opt.setName('user').setDescription('Persona que deseas retirar.').setRequired(true)
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    const user = interaction.options.getUser('user');
    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
    try {
      await removeTicketParticipant(client, channel, ticket, user.id, interaction.member);
      return interaction.editReply(client.t('messages.userRemoved', { user: `<@${user.id}>` }));
    } catch (err) {
      client.logger.error('[Remove] Error:', err);
      return interaction.editReply({ content: err.message || client.t('messages.userRemoveFailed') });
    }
  },
};
