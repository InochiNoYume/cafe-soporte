/**
 * Command: /autoclose pause & /autoclose resume (subcommands)
 * Pauses or resumes the inactivity handling for THIS ticket — the auto-close
 * warning + closure, and the staff-inactivity reminder. Useful when a ticket is
 * deliberately parked (waiting on a third party) and must not be nagged or closed.
 * Staff-only.
 */
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel, setAutoClosePaused } = require('../database');
const { sendTicketEventLog } = require('../utils/ticketLogs');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('autoclose')
    .setDescription('[STAFF/SUPERVISOR] Pausa o reanuda el cierre automático del ticket.')
    .addSubcommand(sub =>
      sub
        .setName('pause')
        .setDescription('[STAFF/SUPERVISOR] Pausa avisos y cierres por inactividad.')
    )
    .addSubcommand(sub =>
      sub
        .setName('resume')
        .setDescription('[STAFF/SUPERVISOR] Reanuda las reglas de inactividad.')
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

    const sub = interaction.options.getSubcommand();
    const isPaused = !!ticket.auto_close_paused;

    // ── /autoclose pause ───────────────────────────────────────────────────────
    if (sub === 'pause') {
      if (isPaused) {
        return interaction.editReply(client.t('messages.autoCloseAlreadyPaused'));
      }

      await setAutoClosePaused(interaction.channelId, true);
      // Drop any pending "will be auto-closed" warning flag so a later resume
      // starts clean (the warning fires fresh once inactivity rules apply again).
      client.autoCloseWarned?.delete(interaction.channelId);

      void sendTicketEventLog(client, interaction.channel, ticket, 'auto_close_paused', interaction.user.id);
      return interaction.editReply({
        embeds: [{
          description: client.t('embeds.autoClosePaused.description', { user: `<@${interaction.user.id}>` }),
          color: 0x6E473B,
        }],
      });
    }

    // ── /autoclose resume ──────────────────────────────────────────────────────
    if (sub === 'resume') {
      if (!isPaused) {
        return interaction.editReply(client.t('messages.autoCloseNotPaused'));
      }

      // Resuming refreshes last_activity in the DB, so the ticket gets a full
      // fresh inactivity window instead of closing immediately for the parked time.
      await setAutoClosePaused(interaction.channelId, false);
      client.autoCloseWarned?.delete(interaction.channelId);

      void sendTicketEventLog(client, interaction.channel, ticket, 'auto_close_resumed', interaction.user.id);
      return interaction.editReply({
        embeds: [{
          description: client.t('embeds.autoCloseResumed.description', { user: `<@${interaction.user.id}>` }),
          color: 0xE89B42,
        }],
      });
    }
  },
};
