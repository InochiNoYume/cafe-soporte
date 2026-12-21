const { MessageFlags } = require('discord.js');
const { getTicketByChannel }     = require('../../database');
const { captureFinalTranscript, withTicketActionLock } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_deleteConfirm',

  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }

    // The button only ever appears in ticket channels, but never delete a
    // channel the bot does not know as a ticket.
    if (!(await getTicketByChannel(interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }

    await interaction.reply({ content: client.t('messages.deletingChannel'), flags: MessageFlags.Ephemeral }).catch(() => null);

    try {
      await withTicketActionLock(interaction.channelId, 'delete', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket) throw new Error(client.t('messages.notATicket'));
        // A reopened ticket needs a fresh transcript before deletion. A closed
        // ticket already has its final close-time transcript.
        if (ticket.status === 'open') {
          await captureFinalTranscript(client, interaction.channel, ticket, interaction.user);
        }
        await interaction.channel.delete(client.t('messages.deleteReason', { user: interaction.user.tag }));
        client.logger.info(`[Delete] Channel ${interaction.channelId} deleted by ${interaction.user.tag}`);
      });
    } catch (err) {
      client.logger.error('[Delete] Failed to delete ticket:', err);
      await interaction.followUp({
        content: 'No se pudo eliminar el ticket. No se ha confirmado la eliminación; revisa los permisos del bot e inténtalo de nuevo.',
        flags: MessageFlags.Ephemeral,
      }).catch(() => null);
    }
  },
};
