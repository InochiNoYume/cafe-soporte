const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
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
      await interaction.editReply('No se pudo eliminar el ticket. No se ha confirmado la eliminación; revisa los permisos del bot e inténtalo de nuevo.')
        .catch(() => null);
    }
  },
};
