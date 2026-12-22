const { closeOrphanedTicket } = require('../utils/ticketActions');
const { getTicketByChannel } = require('../database');
const { sendTicketEventLog } = require('../utils/ticketLogs');

/**
 * A ticket channel deleted directly in Discord (not via the Delete button)
 * leaves its DB row "open". That row would count against the creator's
 * maxTicketOpened forever and be skipped silently by auto-close and the staff
 * reminder, so close it here.
 */
module.exports = {
  name: 'channelDelete',

  async execute(client, channel) {
    if (!client.db || !channel?.guild) return;
    const ticket = await getTicketByChannel(channel.id).catch(() => null);
    await closeOrphanedTicket(client, channel.id);
    if (ticket) void sendTicketEventLog(client, channel, ticket, 'deleted', client.user.id, { Motivo: 'El canal fue eliminado directamente en Discord.' });
  },
};
