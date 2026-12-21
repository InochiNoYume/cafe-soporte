const {
  updateLastActivity, getTicketByChannel, setLastNotifySent,
  setFirstStaffResponse, markSlaBreached,
} = require('../database');
const { businessMinutesBetween } = require('../utils/businessHours');

const NOTIFY_COOLDOWN_MS = 30 * 60_000; // 30 minutes between DM pings per ticket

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

    // ── DM notification: alert creator when staff replies ────────────────────
    if (ticket.notify_on_reply && isStaff) {
      try {
        const now = Date.now();
        if (!ticket.last_notify_sent || now - ticket.last_notify_sent > NOTIFY_COOLDOWN_MS) {
          const creator = await message.guild.members.fetch(ticket.creator_id).catch(() => null);
          if (creator) {
            const link = `https://discord.com/channels/${message.guildId}/${ticket.channel_id}`;
            await creator.user.send({
              embeds: [{
                title: client.t('messages.staffReplyTitle'),
                description: client.t('messages.staffReplyBody', { type: ticket.type, link }),
                color: parseInt(String(client.config.embedColors?.ticketOpened ?? client.config.mainColor ?? '#B86B2B').replace('#', ''), 16) || 0xB86B2B,
                timestamp: new Date().toISOString(),
              }],
            }).catch(() => null);
            await setLastNotifySent(message.channelId);
          }
        }
      } catch { /* notification errors must not break activity tracking */ }
    }
  },
};
