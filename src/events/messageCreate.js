const { parseColor } = require('../utils/embeds');
const {
  updateLastActivity, getTicketByChannel, setLastNotifySent,
  setFirstStaffResponse, markSlaBreached,
} = require('../database');
const { businessMinutesBetween } = require('../utils/businessHours');

const NOTIFY_COOLDOWN_MS = 30 * 60_000; // 30 minutes between DM pings per ticket

/**
 * Send a private notification only when the creator opted in and the cooldown
 * has elapsed. A failed DM must not consume the cooldown.
 */
async function sendStaffReplyNotification({ client, message, ticket, now = Date.now(), fetchCreator, persistSent }) {
  if (!ticket.notify_on_reply) return false;
  if (ticket.last_notify_sent && now - ticket.last_notify_sent <= NOTIFY_COOLDOWN_MS) return false;

  const creator = await fetchCreator(ticket.creator_id);
  // Accept either a GuildMember or a User. Fetching through client.users also
  // allows DMs when the ticket creator has since left the guild.
  const recipient = creator?.user ?? creator;
  if (typeof recipient?.send !== 'function') return false;

  const link = `https://discord.com/channels/${message.guildId}/${ticket.channel_id}`;
  try {
    await recipient.send({
      embeds: [{
        title: client.t('messages.staffReplyTitle'),
        description: client.t('messages.staffReplyBody', { type: ticket.type, link }),
        color: parseColor(client.config.embedColors?.ticketOpened ?? client.config.mainColor ?? '#B86B2B'),
        timestamp: new Date(now).toISOString(),
      }],
    });
  } catch (error) {
    client.logger.warn(`[TicketNotify] No se pudo enviar el DM al creador ${ticket.creator_id}: ${error.message}`);
    return false;
  }

  try {
    await persistSent(message.channelId);
  } catch (error) {
    // The DM was delivered; report the persistence issue but do not resend now.
    client.logger.error(`[TicketNotify] DM enviado, pero no se pudo guardar el cooldown: ${error.message}`);
  }
  return true;
}

module.exports = {
  name: 'messageCreate',

  async execute(client, message) {
    if (message.author.bot || !message.guild) return;

    const ticket = client.db ? await getTicketByChannel(message.channelId) : null;
    if (!ticket || ticket.status !== 'open') return;

    try {
      await updateLastActivity(message.channelId);
    } catch { /* activity tracking must not break message handling */ }

    client.autoCloseWarned?.delete(message.channelId);

    // A ticket creator who also has a staff role is still the customer for
    // their own ticket: never count their message as the first staff response.
    let isStaff = false;
    if (message.author.id !== ticket.creator_id) {
      try {
        const member = await message.guild.members.fetch(message.author.id).catch(() => null);
        isStaff = !!member && client.isStaff(member, client.ticketTypeOf(ticket));
      } catch { /* permissions/cache lookup can fail independently */ }
    }

    // Persist the first staff response once. If the target was already exceeded,
    // preserve the breach even when the first reply arrives before the next scan.
    if (isStaff && !ticket.first_response_at) {
      const slaCfg = client.config.responseSla;
      if (slaCfg?.enabled) {
        const elapsedMinutes = businessMinutesBetween(
          ticket.created_at, Date.now(), client.config.businessHours,
        );
        const targetMinutes = Math.max(1, Number(slaCfg.targetHours) || 4) * 60;
        if (elapsedMinutes >= targetMinutes) {
          await markSlaBreached(message.channelId).catch(() => null);
        }
      }
      await setFirstStaffResponse(message.channelId).catch(() => null);
    }

    // ── DM notification: only a successful delivery starts the cooldown ─────
    if (isStaff && ticket.notify_on_reply) {
      await sendStaffReplyNotification({
        client,
        message,
        ticket,
        fetchCreator: userId => client.users.fetch(userId).catch(error => {
          client.logger.warn(`[TicketNotify] No se pudo localizar al usuario ${userId}: ${error.message}`);
          return null;
        }),
        persistSent: setLastNotifySent,
      });
    }
  },
};

module.exports.sendStaffReplyNotification = sendStaffReplyNotification;
