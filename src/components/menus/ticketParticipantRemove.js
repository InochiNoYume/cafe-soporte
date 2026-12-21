const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { withTicketActionLock } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_participantRemove',
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket || ticket.status !== 'open') return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    const userId = interaction.values[0];
    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      await withTicketActionLock(channel.id, 'remove participant', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket || ticket.status !== 'open') throw new Error(client.t('messages.notATicket'));
        if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) throw new Error(client.t('messages.onlyStaff'));
        if (userId === ticket.creator_id) throw new Error('No puedes retirar el acceso al creador del ticket.');
        if (userId === ticket.claimed_by) throw new Error('Transfiere o libera el ticket antes de retirar al encargado.');
        await channel.permissionOverwrites.delete(userId);
      });
      return interaction.editReply(`Se retiró el acceso a <@${userId}>.`);
    } catch (error) {
      client.logger.error('[TicketParticipants/Remove] ', error);
      return interaction.editReply(error.message || 'No se pudo retirar el acceso a esa persona.');
    }
  },
};
