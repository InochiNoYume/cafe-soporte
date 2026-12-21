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

module.exports = {
  customId: 'tb_notifyToggle',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);

    if (!ticket) {
      return interaction.editReply(client.t('messages.notATicket'));
    }

    // Only the ticket creator may toggle this
    if (interaction.user.id !== ticket.creator_id) {
      return interaction.editReply(client.t('messages.onlyCreatorNotify'));
    }

    // Acknowledge before writing to SQLite so the component interaction
    // cannot expire while the database is busy.
    const newValue = ticket.notify_on_reply ? 0 : 1;

    try {
      await setNotifyOnReply(interaction.channelId, newValue);
      const newRow = new ActionRowBuilder().addComponents(
        buildNotifyButton(newValue === 1, client)
      );
      // The notification control now shares the original ticket message with
      // the staff action menu. Preserve every other component row when toggled.
      const existingRows = (interaction.message?.components ?? [])
        .filter(row => !row.components?.some(component => component.customId === 'tb_notifyToggle'))
        .map(row => ActionRowBuilder.from(row));
      await interaction.message.edit({ components: [...existingRows, newRow] });
      await interaction.editReply(newValue ? 'Las notificaciones por mensaje directo están activadas.' : 'Las notificaciones por mensaje directo están desactivadas.');
    } catch (error) {
      client.logger.error(`[NotifyToggle] ${error.message}`);
      await interaction.editReply(`No se pudo actualizar la preferencia de avisos: ${error.message}`).catch(() => null);
    }
  },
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
