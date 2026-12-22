const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const {
  captureFinalTranscript,
  buildTranscriptFile,
  performReopen,
  withTicketPermissionTransition,
} = require('../../utils/ticketActions');
const { ticketLogEmbed } = require('../../utils/embeds');
const { sendTicketEventLog } = require('../../utils/ticketLogs');

module.exports = {
  customId: 'tb_deleteConfirm',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    await interaction.editReply(client.t('messages.deletingChannel'));
    let closedByDelete = false;
    let transcriptUrl = null;
    let transcriptFile = null;
    let transcriptBackground = null;

    try {
      // Like MSK, capture the final transcript before deleting the channel.
      // The short permission-transition guard only prevents delete from racing
      // with close/reopen or participant permission edits; it never queues work.
      await withTicketPermissionTransition(channel.id, 'delete', async () => {
        const fresh = await getTicketByChannel(channel.id);
        if (!fresh) throw new Error(client.t('messages.notATicket'));
        if (!(await client.isStaffIn(interaction.member, channel.id, fresh))) {
          throw new Error(client.t('messages.onlyStaff'));
        }

        if (fresh.status === 'open') {
          closedByDelete = true;
          const captured = await captureFinalTranscript(client, channel, fresh, interaction.user);
          transcriptUrl = captured?.transcriptUrl ?? null;
          transcriptFile = captured?.transcriptFile ?? null;
          transcriptBackground = captured?.background ?? null;
        } else if (fresh.transcript && /^\s*</.test(fresh.transcript)) {
          transcriptFile = buildTranscriptFile(client, fresh, fresh.transcript);
        }

        void sendTicketEventLog(client, channel, fresh, 'deleted', interaction.user.id);
        await channel.delete(client.t('messages.deleteReason', { user: interaction.user.tag }));
      });

      client.logger.info(`[Delete] Channel ${channel.id} deleted by ${interaction.user.tag}`);
      await interaction.editReply('El ticket se eliminó correctamente.').catch(() => null);

      // Audit delivery is secondary, as in MSK. It must not hold the delete
      // interaction open after Discord has accepted the channel deletion.
      if (client.config.logs && client.config.logsChannelId) {
        void (async () => {
          const logChannel = await interaction.guild.channels.fetch(client.config.logsChannelId).catch(error => {
            client.logger.error('[Delete] Could not fetch log channel:', error);
            return null;
          });
          if (!logChannel?.isTextBased?.() || !logChannel.send) {
            client.logger.error(`[Delete] Log channel ${client.config.logsChannelId} is missing or cannot receive messages.`);
            return;
          }

          const latestTicket = await getTicketByChannel(channel.id).catch(() => null) ?? ticket;
          const closer = interaction.user ?? client.user;
          const duration = (latestTicket.closed_at ?? Date.now()) - latestTicket.created_at;
          const payload = {
            embeds: [ticketLogEmbed(client, {
              ticket: latestTicket,
              closer,
              reason: latestTicket.close_reason || client.t('messages.deleteReason', { user: closer.tag ?? closer.username }),
              duration,
              transcriptUrl,
            })],
          };
          if (transcriptFile) payload.files = [transcriptFile];
          await logChannel.send(payload).catch(error =>
            client.logger.error('[Delete] Channel deleted, but audit log could not be sent:', error)
          );

          if (transcriptBackground) {
            const result = await transcriptBackground;
            if (!result?.transcriptFile && !result?.transcriptUrl) return;
            const followUp = {};
            if (result.transcriptUrl) followUp.content = `Transcripción final del ticket #${ticket.id}: ${result.transcriptUrl}`;
            if (result.transcriptFile) followUp.files = [result.transcriptFile];
            await logChannel.send(followUp).catch(error =>
              client.logger.error('[Delete] Could not deliver background transcript:', error)
            );
          }
        })().catch(error => client.logger.error('[Delete] Background audit delivery failed:', error));
      }
    } catch (error) {
      client.logger.error('[Delete] Failed to delete ticket:', error);

      // If deletion failed after an open ticket was snapshotted as closed,
      // restore it through the same complete reopen function, not a DB-only
      // status flip that leaves the channel permissions and summary stale.
      if (closedByDelete) {
        const remainingChannel = await interaction.guild.channels.fetch(interaction.channelId).catch(() => null);
        if (remainingChannel) {
          const latestTicket = await getTicketByChannel(interaction.channelId).catch(() => null);
          if (latestTicket?.status === 'closed') {
            await performReopen(client, remainingChannel, latestTicket, interaction.user).catch(rollbackError => {
              client.logger.error('[Delete] Could not restore ticket after failed deletion:', rollbackError);
            });
          }
        }
      }

      await interaction.editReply(
        'No se pudo eliminar el ticket. El canal sigue disponible; se ha intentado restaurar su estado. Revisa los permisos del bot.'
      ).catch(() => null);
    }
  },
};
