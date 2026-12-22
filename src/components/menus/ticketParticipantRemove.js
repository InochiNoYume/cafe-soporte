const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { removeTicketParticipant, refreshTicketMessage, scheduleTicketPresentation } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_participantRemove',
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket || ticket.status !== 'open') {
      return interaction.editReply(client.t('messages.notATicket'));
    }
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    const userId = interaction.values?.[0];
    if (!userId) return interaction.editReply('Selecciona a una persona válida.');
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      const fresh = await removeTicketParticipant(client, channel, ticket, userId, interaction.member);
      scheduleTicketPresentation(client, channel.id, 'Participant', [
        () => refreshTicketMessage(channel, !!fresh.claimed_by, fresh, {}, client),
      ]);
      return interaction.editReply(`Se retiró el acceso a <@${userId}>.`);
    } catch (error) {
      client.logger.error('[TicketParticipants/Remove] ', error);
      return interaction.editReply(error.message || 'No se pudo retirar el acceso a esa persona.');
    }
  },
};
