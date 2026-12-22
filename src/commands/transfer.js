const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { performTransfer } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('transfer')
    .setDescription('[STAFF/SUPERVISOR] Transfiere un ticket reclamado a otro miembro autorizado.')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('Miembro del equipo que recibirá el ticket.')
        .setRequired(true)
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const ticket = await getTicketByChannel(interaction.channelId);
      if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
      if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
        return interaction.editReply(client.t('messages.onlyStaff'));
      }
      if (ticket.status !== 'open') {
        return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
      }
      if (!ticket.claimed_by) {
        return interaction.editReply(client.t('messages.notClaimed'));
      }

      const target = interaction.options.getUser('user', true);
      const channel = interaction.channel
        ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

      await performTransfer(client, channel, ticket, target.id, interaction.user.id);
      return interaction.editReply(`El ticket fue transferido a <@${target.id}>.`);
    } catch (error) {
      client.logger.error(`[Transfer] ${error.stack ?? error.message}`);
      return interaction.editReply(`No se pudo transferir el ticket: ${error.message}`).catch(() => null);
    }
  },
};
