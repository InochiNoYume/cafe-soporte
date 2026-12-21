const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const { buildTicketPanel } = require('../utils/panel');
const { getPanelMessage, savePanelMessage } = require('../database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Send the ticket panel to the configured channel.')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const channelId = client.config.openTicketChannelId;
    const channel   = await interaction.guild.channels.fetch(channelId).catch(() => null);

    if (!channel) {
      return interaction.editReply(client.t('messages.panelChannelNotFound', { channel: channelId }));
    }

    const { embeds, components, files } = buildTicketPanel(client);

    try {
      const previous = await getPanelMessage(interaction.guildId).catch(error => {
        client.logger.warn(`[Setup] Could not read the saved panel reference: ${error.message}`);
        return null;
      });
      let sent = null;

      // Reuse the saved panel message whenever it is still in the configured
      // channel. Re-running /setup therefore refreshes the panel instead of
      // publishing another active copy.
      if (previous?.channel_id === channel.id) {
        const existing = await channel.messages.fetch(previous.message_id).catch(() => null);
        if (existing?.author?.id === client.user.id) {
          sent = await existing.edit({ embeds, components, files, attachments: [] });
        }
      }

      if (!sent) {
        sent = await channel.send({ embeds, components, files });
        // If the configured destination changed, remove the previous panel only
        // after the replacement was successfully sent. Never delete a message
        // that does not belong to this bot.
        if (previous && previous.channel_id !== channel.id) {
          const oldChannel = await client.channels.fetch(previous.channel_id).catch(() => null);
          const oldMessage = await oldChannel?.messages.fetch(previous.message_id).catch(() => null);
          if (oldMessage?.author?.id === client.user.id) {
            await oldMessage.delete().catch(error => client.logger.warn(`[Setup] Could not remove previous panel: ${error.message}`));
          }
        }
      }

      // Persist the panel location so it can auto-refresh on every boot.
      await savePanelMessage(interaction.guildId, channel.id, sent.id);
      await interaction.editReply(client.t('messages.panelSent', { channel: channel.id }));
    } catch (err) {
      client.logger.error('[Setup] Failed to send panel:', err);
      await interaction.editReply(client.t('messages.panelSendFailed'));
    }
  },
};
