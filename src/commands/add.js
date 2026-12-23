const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { addTicketParticipant } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('add')
    .setDescription('[STAFF/SUPERVISOR] Añade a una persona al ticket.')
    .addUserOption(opt =>
      opt.setName('user').setDescription('Persona que deseas añadir.').setRequired(true)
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
      await addTicketParticipant(client, channel, ticket, user.id, interaction.member);
      return interaction.editReply(client.t('messages.userAdded', { user: `<@${user.id}>` }));
    } catch (err) {
      client.logger.error('[Add] Error:', err);
      return interaction.editReply({ content: err.message || client.t('messages.userAddFailed') });
    }
  },
};
