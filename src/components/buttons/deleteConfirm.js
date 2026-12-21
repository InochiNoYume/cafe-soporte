const { MessageFlags } = require('discord.js');
const { getTicketByChannel, reopenTicket } = require('../../database');
const { captureFinalTranscript, withTicketActionLock } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_deleteConfirm',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const currentTicket = await getTicketByChannel(interaction.channelId);
    if (!currentTicket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, currentTicket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    await interaction.editReply(client.t('messages.deletingChannel'));
    try {
      await withTicketActionLock(interaction.channelId, 'delete', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket) throw new Error(client.t('messages.notATicket'));
        if (ticket.status === 'open') {
          await captureFinalTranscript(client, interaction.channel, ticket, interaction.user);
        }
        await interaction.channel.delete(client.t('messages.deleteReason', { user: interaction.user.tag }));
        client.logger.info(`[Delete] Channel ${interaction.channelId} deleted by ${interaction.user.tag}`);
      });
    } catch (err) {
      client.logger.error('[Delete] Failed to delete ticket:', err);

      // captureFinalTranscript() closes the DB row before the Discord channel
      // deletion so the transcript has a final state. If Discord rejects the
      // deletion, restore the open state while the channel still exists.
      const remainingChannel = await interaction.guild.channels.fetch(interaction.channelId).catch(() => null);
      if (remainingChannel) {
        const latestTicket = await getTicketByChannel(interaction.channelId).catch(() => null);
        if (latestTicket?.status === 'closed') {
          await reopenTicket(interaction.channelId).catch(rollbackError => {
            client.logger.error('[Delete] Could not restore ticket state after failed channel deletion:', rollbackError);
          });
        }
      }

      await interaction.editReply('No se pudo eliminar el ticket. El canal sigue disponible; se ha intentado restaurar su estado para que puedas volver a intentarlo. Revisa los permisos del bot.')
        .catch(() => null);
    }
  },
};
