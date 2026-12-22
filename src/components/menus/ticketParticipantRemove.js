const { MessageFlags, OverwriteType } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { refreshTicketMessage, scheduleTicketPresentation, withTicketPermissionTransition } = require('../../utils/ticketActions');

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
    if (userId === ticket.creator_id) {
      return interaction.editReply('No puedes retirar el acceso al creador del ticket.');
    }
    if (userId === ticket.claimed_by) {
      return interaction.editReply('Transfiere o libera el ticket antes de retirar al encargado.');
    }

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      // Re-read after channel resolution and revalidate the exact target before
      // removing access; no lock or queue is used.
      const fresh = await getTicketByChannel(interaction.channelId);
      if (!fresh || fresh.status !== 'open') {
        return interaction.editReply(client.t('messages.notATicket'));
      }
      if (!(await client.isStaffIn(interaction.member, interaction.channelId, fresh))) {
        return interaction.editReply(client.t('messages.onlyStaff'));
      }
      if (userId === fresh.creator_id) {
        return interaction.editReply('No puedes retirar el acceso al creador del ticket.');
      }
      if (userId === fresh.claimed_by) {
        return interaction.editReply('Transfiere o libera el ticket antes de retirar al encargado.');
      }
      const targetOverwrite = channel.permissionOverwrites.cache.get(userId);
      if (!targetOverwrite || targetOverwrite.type !== OverwriteType.Member) {
        return interaction.editReply('Esa persona no tiene acceso añadido directamente a este ticket.');
      }
      const targetMember = interaction.guild.members.cache?.get(userId)
        ?? await interaction.guild.members.fetch(userId).catch(() => null);
      const isPrivileged = userId === client.ownerUserId ||
        [...(client.adminUserIds ?? [])].includes(userId) ||
        (targetMember && (client.isSupervisor?.(targetMember) || client.isAdminUser?.(targetMember)));
      if (isPrivileged) {
        return interaction.editReply('No puedes retirar el acceso de un administrador o supervisor.');
      }

      // Match MSK's direct participant removal: remove only the selected
      // member's explicit participant overwrite, without a shared action queue.
      await withTicketPermissionTransition(channel.id, 'participant:remove', () => channel.permissionOverwrites.delete(userId));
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
