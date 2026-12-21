/**
 * Command: /lock & /unlock (subcommands)
 * Locks or unlocks a ticket — prevents the creator and added users from sending messages.
 * Staff-only.
 */
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel, lockTicket, unlockTicket } = require('../database');
const { editParticipantAccess, refreshTicketMessage, withTicketActionLock } = require('../utils/ticketActions');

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
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({
        content: client.t('messages.noPermission'),
        flags: MessageFlags.Ephemeral,
      });
    }

    const ticket = await getTicketByChannel(interaction.channelId);

    if (!ticket) {
      return interaction.reply({
        content: client.t('messages.notATicket'),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (ticket.status !== 'open') {
      return interaction.reply({
        content: client.t('messages.ticketAlreadyClosed'),
        flags: MessageFlags.Ephemeral,
      });
    }

    // Ensure we have a usable channel reference
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    if (!channel) {
      return interaction.reply({
        content: client.t('messages.channelNotFound'),
        flags: MessageFlags.Ephemeral,
      });
    }

    const sub = interaction.options.getSubcommand();

    // ── /lock lock ─────────────────────────────────────────────────────────────
    if (sub === 'lock') {
      if (ticket.locked) {
        return interaction.reply({
          content: client.t('messages.alreadyLocked'),
          flags: MessageFlags.Ephemeral,
        });
      }

      const reason = interaction.options.getString('reason') ?? null;

      // One permission edit per participant can outlast Discord's 3 s reply
      // window, so acknowledge first.
      await interaction.deferReply();

      const updated = await withTicketActionLock(channel.id, 'lock', async () => {
        const fresh = await getTicketByChannel(interaction.channelId);
        if (!fresh || fresh.status !== 'open') throw new Error('El ticket ya no está abierto.');
        if (fresh.locked) throw new Error('El ticket ya está bloqueado.');
        await editParticipantAccess(client, channel, fresh, { SendMessages: false }, { strict: true });
        try {
          await lockTicket(interaction.channelId);
        } catch (error) {
          await editParticipantAccess(client, channel, fresh, { SendMessages: true }, { strict: true })
            .catch(rollbackError => client.logger.error(`[Lock] Permission rollback failed: ${rollbackError.message}`));
          throw error;
        }
        const next = { ...fresh, locked: 1 };
        await refreshTicketMessage(channel, !!fresh.claimed_by, next, { locked: 1 }, client);
        return next;
      });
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
        return interaction.reply({
          content: client.t('messages.notLocked'),
          flags: MessageFlags.Ephemeral,
        });
      }

      await interaction.deferReply();

      const updated = await withTicketActionLock(channel.id, 'unlock', async () => {
        const fresh = await getTicketByChannel(interaction.channelId);
        if (!fresh || fresh.status !== 'open') throw new Error('El ticket ya no está abierto.');
        if (!fresh.locked) throw new Error('El ticket ya está desbloqueado.');
        await editParticipantAccess(client, channel, fresh, { SendMessages: true }, { strict: true });
        try {
          await unlockTicket(interaction.channelId);
        } catch (error) {
          await editParticipantAccess(client, channel, fresh, { SendMessages: false }, { strict: true })
            .catch(rollbackError => client.logger.error(`[Unlock] Permission rollback failed: ${rollbackError.message}`));
          throw error;
        }
        const next = { ...fresh, locked: 0 };
        await refreshTicketMessage(channel, !!fresh.claimed_by, next, { locked: 0 }, client);
        return next;
      });
      return interaction.editReply({
        embeds: [{
          description: client.t('embeds.unlocked.description', { user: `<@${interaction.user.id}>` }),
          color: parseInt(String(client.config.embedColors?.ticketReopened ?? '#586E38').replace('#', ''), 16) || 0x586E38,
        }],
      });
    }
  },
};
