const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');

module.exports = {
  customId: 'tb_participantRemove',
  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket || ticket.status !== 'open') {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }

    const userId = interaction.values[0];
    if (userId === ticket.creator_id) {
      return interaction.reply({ content: 'No puedes retirar el acceso al creador del ticket.', flags: MessageFlags.Ephemeral });
    }
    if (userId === ticket.claimed_by) {
      return interaction.reply({ content: 'Transfiere o libera el ticket antes de retirar al encargado.', flags: MessageFlags.Ephemeral });
    }
    const member = await interaction.guild.members.fetch(userId).catch(() => null);
    if (member && client.isStaff(member, client.ticketTypeOf(ticket))) {
      return interaction.reply({
        content: 'No puedes retirar el acceso de un miembro del equipo mediante esta opción.',
        flags: MessageFlags.Ephemeral,
      });
    }

    try {
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.reply({ content: client.t('messages.channelNotFound'), flags: MessageFlags.Ephemeral });
      await channel.permissionOverwrites.delete(userId);
      return interaction.reply({ content: `Se retiró el acceso de <@${userId}>.`, flags: MessageFlags.Ephemeral });
    } catch (error) {
      client.logger.error('[TicketParticipants/Remove] ', error);
      return interaction.reply({ content: 'No se pudo retirar el acceso a esa persona.', flags: MessageFlags.Ephemeral });
    }
  },
};
