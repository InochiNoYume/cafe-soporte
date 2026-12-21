const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { withTicketActionLock } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_participantRemove',
  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }
    const userId = interaction.values[0];
    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.reply({ content: client.t('messages.channelNotFound'), flags: MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await withTicketActionLock(channel.id, 'remove participant', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket || ticket.status !== 'open') throw new Error(client.t('messages.notATicket'));
        if (userId === ticket.creator_id) throw new Error('No puedes retirar el acceso al creador del ticket.');
        if (userId === ticket.claimed_by) throw new Error('Transfiere o libera el ticket antes de retirar al encargado.');
        const member = await interaction.guild.members.fetch(userId).catch(() => null);
        if (member && client.isStaff(member, client.ticketTypeOf(ticket))) {
          throw new Error('No puedes retirar el acceso de un miembro del equipo mediante esta opción.');
        }
        await channel.permissionOverwrites.delete(userId);
      });
      return interaction.editReply({ content: `Se retiró el acceso de <@${userId}>.` });
    } catch (error) {
      client.logger.error('[TicketParticipants/Remove] ', error);
      return interaction.editReply({ content: error.message || 'No se pudo retirar el acceso a esa persona.' });
    }
  },
};
