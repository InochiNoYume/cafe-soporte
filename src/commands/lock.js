/**
 * Command: /lock & /unlock (subcommands)
 * Locks or unlocks a ticket — prevents the creator and added users from sending messages.
 * Staff-only.
 */
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel, lockTicket, unlockTicket } = require('../database');
const { editParticipantAccess, restoreOverwrites, refreshTicketMessage, withTicketPermissionTransition, scheduleTicketPresentation } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('[STAFF/SUPERVISOR] Bloquea o habilita los mensajes del ticket.')
    .addSubcommand(sub =>
      sub
        .setName('lock')
        .setDescription('Bloquea el ticket para impedir que el usuario escriba.')
        .addStringOption(opt =>
          opt
            .setName('reason')
            .setDescription('Motivo del bloqueo (opcional).')
            .setRequired(false)
            .setMaxLength(300)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('unlock')
        .setDescription('Unlock this ticket — restore the user\'s ability to send messages')
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.noPermission'));
    }

    if (ticket.status !== 'open') {
      return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    }

    // Ensure we have a usable channel reference
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    if (!channel) {
      return interaction.editReply(client.t('messages.channelNotFound'));
    }

    const sub = interaction.options.getSubcommand();

    // ── /lock lock ─────────────────────────────────────────────────────────────
    if (sub === 'lock') {
      if (ticket.locked) {
        return interaction.editReply(client.t('messages.alreadyLocked'));
      }

      const reason = interaction.options.getString('reason') ?? null;

      // One permission edit per participant can outlast Discord's 3 s reply
      // window, so acknowledge first.
      try {
        await withTicketPermissionTransition(channel.id, 'lock', async () => {
          const fresh = await getTicketByChannel(interaction.channelId);
          if (!fresh || fresh.status !== 'open') throw new Error('El ticket ya no está abierto.');
          if (!(await client.isStaffIn(interaction.member, interaction.channelId, fresh))) throw new Error(client.t('messages.noPermission'));
          if (fresh.locked) throw new Error('El ticket ya está bloqueado.');
          const permissionSnapshots = await editParticipantAccess(client, channel, fresh, { SendMessages: false }, { strict: true });
          try {
            await lockTicket(interaction.channelId);
          } catch (error) {
            await restoreOverwrites(channel, permissionSnapshots);
            throw error;
          }
          const next = { ...fresh, locked: 1 };
          scheduleTicketPresentation(client, channel.id, 'Lock', [
            () => refreshTicketMessage(channel, !!fresh.claimed_by, next, { locked: 1 }, client),
          ]);
          return next;
        });
      } catch (error) {
        client.logger.error(`[Lock] No se pudo bloquear el ticket: ${error.stack ?? error.message}`);
        return interaction.editReply(`No se pudo bloquear el ticket: ${error.message}`).catch(() => null);
      }
      return interaction.editReply({
        embeds: [{
          description: reason
            ? client.t('embeds.locked.withReason', { user: `<@${interaction.user.id}>`, reason })
            : client.t('embeds.locked.description', { user: `<@${interaction.user.id}>` }),
          color: parseInt(String(client.config.embedColors?.ticketClosed ?? '#6E473B').replace('#', ''), 16) || 0x6E473B,
        }],
      });
    }

    // ── /lock unlock ───────────────────────────────────────────────────────────
    if (sub === 'unlock') {
      if (!ticket.locked) {
        return interaction.editReply(client.t('messages.notLocked'));
      }

      try {
        await withTicketPermissionTransition(channel.id, 'unlock', async () => {
          const fresh = await getTicketByChannel(interaction.channelId);
          if (!fresh || fresh.status !== 'open') throw new Error('El ticket ya no está abierto.');
          if (!(await client.isStaffIn(interaction.member, interaction.channelId, fresh))) throw new Error(client.t('messages.noPermission'));
          if (!fresh.locked) throw new Error('El ticket ya está desbloqueado.');
          const permissionSnapshots = await editParticipantAccess(client, channel, fresh, { SendMessages: true }, { strict: true });
          try {
            await unlockTicket(interaction.channelId);
          } catch (error) {
            await restoreOverwrites(channel, permissionSnapshots);
            throw error;
          }
          const next = { ...fresh, locked: 0 };
          scheduleTicketPresentation(client, channel.id, 'Unlock', [
            () => refreshTicketMessage(channel, !!fresh.claimed_by, next, { locked: 0 }, client),
          ]);
          return next;
        });
      } catch (error) {
        client.logger.error(`[Unlock] No se pudo desbloquear el ticket: ${error.stack ?? error.message}`);
        return interaction.editReply(`No se pudo desbloquear el ticket: ${error.message}`).catch(() => null);
      }
      return interaction.editReply({
        embeds: [{
          description: client.t('embeds.unlocked.description', { user: `<@${interaction.user.id}>` }),
          color: parseInt(String(client.config.embedColors?.ticketReopened ?? '#586E38').replace('#', ''), 16) || 0x586E38,
        }],
      });
    }
  },
};
