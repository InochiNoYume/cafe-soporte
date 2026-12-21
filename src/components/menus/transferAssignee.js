const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performTransfer } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_transferAssignee',
  async execute(client, interaction) {
    // Defer immediately: member resolution and permission updates may require REST calls.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open' || !ticket.claimed_by) {
      return interaction.editReply('Solo se puede transferir un ticket abierto y reclamado.');
    }

    const targetId = interaction.values[0];
    const target = interaction.guild.members.cache?.get(targetId)
      ?? await interaction.guild.members.fetch(targetId).catch(() => null);
    if (!target || !client.isStaff(target, client.ticketTypeOf(ticket))) {
      return interaction.editReply({ content: 'El miembro seleccionado no pertenece al equipo autorizado para este tipo de ticket.' });
    }

    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply({ content: client.t('messages.channelNotFound') });
    try {
      await performTransfer(client, channel, ticket, targetId, interaction.user.id);
      return interaction.editReply(`El ticket fue transferido a <@${targetId}>.`);
    } catch (error) {
      client.logger.error('[TicketTransfer] ', error);
      return interaction.editReply(`No se pudo transferir el ticket: ${error.message}`);
    }
  },
};
