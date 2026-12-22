const { MessageFlags } = require('discord.js');
const { getTicketByChannel, reopenTicket } = require('../../database');
const { captureFinalTranscript, buildTranscriptFile, withTicketActionLock } = require('../../utils/ticketActions');
const { ticketLogEmbed } = require('../../utils/embeds');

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
    let transcriptBackground = null;
    try {
      await withTicketActionLock(interaction.channelId, 'delete', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket) throw new Error(client.t('messages.notATicket'));
        if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
          throw new Error(client.t('messages.onlyStaff'));
        }
        let transcriptUrl = null;
        let transcriptFile = null;
        if (ticket.status === 'open') {
          const transcript = await captureFinalTranscript(client, interaction.channel, ticket, interaction.user);
          transcriptUrl = transcript.transcriptUrl;
          transcriptFile = transcript.transcriptFile;
          transcriptBackground = transcript.background;
        } else if (ticket.transcript && /^\s*</.test(ticket.transcript)) {
          // Closed tickets already have a transcript snapshot in SQLite.
          // Include it in the deletion audit rather than silently dropping it.
          transcriptFile = buildTranscriptFile(client, ticket, ticket.transcript);
        }

        // Delete the Discord channel first. The audit record must describe a
        // completed deletion, not an attempted one. Logging is best-effort and
        // must never prevent the actual channel deletion.
        await interaction.channel.delete(client.t('messages.deleteReason', { user: interaction.user.tag }));
        client.logger.info(`[Delete] Channel ${interaction.channelId} deleted by ${interaction.user.tag}`);
        // Confirm the destructive action immediately; audit delivery is best-effort.
        await interaction.editReply('El ticket se eliminó correctamente.').catch(() => null);

        if (client.config.logs && client.config.logsChannelId) {
          const logChannel = await interaction.guild.channels.fetch(client.config.logsChannelId).catch(error => {
            client.logger.error('[Delete] Could not fetch log channel:', error);
            return null;
          });
          if (!logChannel?.isTextBased?.() || !logChannel.send) {
            client.logger.error(`[Delete] Log channel ${client.config.logsChannelId} is missing or cannot receive messages.`);
          } else {
            const latestTicket = await getTicketByChannel(interaction.channelId).catch(() => null) ?? ticket;
            const closer = interaction.user ?? client.user;
            const duration = (latestTicket.closed_at ?? Date.now()) - latestTicket.created_at;
            const logPayload = {
              embeds: [ticketLogEmbed(client, {
                ticket: latestTicket, closer,
                reason: latestTicket.close_reason || client.t('messages.deleteReason', { user: closer.tag ?? closer.username }),
                duration, transcriptUrl,
              })],
            };
            if (transcriptFile) logPayload.files = [transcriptFile];
            await logChannel.send(logPayload).catch(error => client.logger.error('[Delete] Channel deleted, but audit log could not be sent:', error));

            // HTML rendering and uploads finish after the channel has been deleted.
            if (transcriptBackground) {
              void transcriptBackground.then(async result => {
                if (!result?.transcriptFile && !result?.transcriptUrl) return;
                const followUp = {};
                if (result.transcriptUrl) followUp.content = `Transcripción final del ticket #${ticket.id}: ${result.transcriptUrl}`;
                if (result.transcriptFile) followUp.files = [result.transcriptFile];
                await logChannel.send(followUp).catch(error =>
                  client.logger.error('[Delete] Could not deliver background transcript:', error)
                );
              });
            }
          }
        } else {
          client.logger.warn('[Delete] Logs are disabled or LOGS_CHANNEL_ID is not configured.');
        }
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
