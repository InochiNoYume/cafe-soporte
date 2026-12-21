const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performTransfer } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_transferAssignee',
  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }

    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket || ticket.status !== 'open' || !ticket.claimed_by) {
      return interaction.reply({ content: 'Solo se puede transferir un ticket abierto y reclamado.', flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const targetId = interaction.values[0];
    const target = await interaction.guild.members.fetch(targetId).catch(() => null);
    if (!target || !client.isStaff(target, client.ticketTypeOf(ticket))) {
      return interaction.editReply({ content: 'El miembro seleccionado no pertenece al equipo autorizado para este tipo de ticket.' });
    }

    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply({ content: client.t('messages.channelNotFound') });
    try {
      await performTransfer(client, channel, ticket, targetId);
      return interaction.editReply(`El ticket fue transferido a <@${targetId}>.`);
    } catch (error) {
      client.logger.error('[TicketTransfer] ', error);
      return interaction.editReply(`No se pudo transferir el ticket: ${error.message}`);
    }
  },
};
