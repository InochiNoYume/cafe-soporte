const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { addTicketParticipant, refreshTicketMessage, scheduleTicketPresentation } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_participantAdd',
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
    if (userId === ticket.creator_id) {
      return interaction.editReply('El creador ya tiene acceso al ticket.');
    }

    const selectedMember = interaction.guild.members.cache?.get(userId)
      ?? await interaction.guild.members.fetch(userId).catch(() => null);
    if (!selectedMember) {
      return interaction.editReply('No se pudo encontrar a esa persona en el servidor.');
    }

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      const fresh = await addTicketParticipant(client, channel, ticket, userId, interaction.member);
      scheduleTicketPresentation(client, channel.id, 'Participant', [
        () => refreshTicketMessage(channel, !!fresh.claimed_by, fresh, {}, client),
      ]);
      return interaction.editReply(`Se añadió a <@${userId}> al ticket.`);
    } catch (error) {
      client.logger.error('[TicketParticipants/Add] ', error);
      return interaction.editReply(error.message || 'No se pudo añadir a esa persona. Comprueba los permisos del bot.');
    }
  },
};
