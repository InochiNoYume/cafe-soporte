/**
 * Button: tb_notifyToggle
 * Toggles DM notifications for the ticket creator.
 * Only the ticket creator can interact with this button.
 */
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const { getTicketByChannel, setNotifyOnReply } = require('../../database');
const { withTicketActionLock } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_notifyToggle',

  async execute(client, interaction) {
    // Acknowledge first; the DB lookup and per-ticket lock may wait.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    let newValue;
    try {
      await withTicketActionLock(interaction.channelId, 'toggle notifications', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket) throw new Error(client.t('messages.notATicket'));
        if (interaction.user.id !== ticket.creator_id) {
          throw new Error(client.t('messages.onlyCreatorNotify'));
        }

        // Read and write inside the same ticket lock so rapid double-clicks
        // toggle predictably instead of applying the same stale value twice.
        newValue = ticket.notify_on_reply ? 0 : 1;
        await setNotifyOnReply(interaction.channelId, newValue);
      });

      const newRow = new ActionRowBuilder().addComponents(buildNotifyButton(newValue === 1, client));
      const existingRows = (interaction.message?.components ?? [])
        .filter(row => !row.components?.some(component => component.customId === 'tb_notifyToggle'))
        .map(row => ActionRowBuilder.from(row));
      await interaction.message.edit({ components: [...existingRows, newRow] });
      await interaction.editReply(newValue
        ? 'Las notificaciones por mensaje directo están activadas.'
        : 'Las notificaciones por mensaje directo están desactivadas.');
    } catch (error) {
      client.logger.error(`[NotifyToggle] ${error.message}`);
      await interaction.editReply(`No se pudo actualizar la preferencia de avisos: ${error.message}`).catch(() => null);
    }
  }
};

/**
 * Builds the notification toggle button.
 * @param {boolean} enabled  Current notification state
 * @param {import('../../client').TicketClient} client
 * @returns {ButtonBuilder}
 */
function buildNotifyButton(enabled, client) {
  return new ButtonBuilder()
    .setCustomId('tb_notifyToggle')
    .setLabel(enabled ? client.t('buttons.notifyOn') : client.t('buttons.notifyOff'))
    .setStyle(enabled ? ButtonStyle.Success : ButtonStyle.Secondary);
}

module.exports.buildNotifyButton = buildNotifyButton;
