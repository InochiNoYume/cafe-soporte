const {
  SlashCommandBuilder,
  MessageFlags,
} = require('discord.js');
const { buildTicketPanel } = require('../utils/panel');
const { getPanelMessage, savePanelMessage } = require('../database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('[ADMIN] Publica o actualiza el panel de tickets en el canal configurado.'),

  async execute(client, interaction) {
    if (!client.isAdminUser(interaction.user)) {
      return interaction.reply({ content: '◇ Este comando requiere acceso [ADMIN].', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const channelId = client.config.openTicketChannelId;
    const channel   = await interaction.guild.channels.fetch(channelId).catch(() => null);

    if (!channel) {
      return interaction.editReply(client.t('messages.panelChannelNotFound', { channel: channelId }));
    }

    const { embeds, attributionEmbed, components, files } = buildTicketPanel(client);

    try {
      const previous = await getPanelMessage(interaction.guildId).catch(error => {
        client.logger.warn(`[Setup] Could not read the saved panel reference: ${error.message}`);
        return null;
      });
      let sent = null;
      let previousMessageToDelete = null;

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
          const isPreviousPanel = oldMessage?.components?.some(row =>
            row.components?.some(component => ['tb_open', 'tb_panelSelect'].includes(component.customId))
          );
          if (oldMessage?.author?.id === client.user.id && isPreviousPanel) {
            previousMessageToDelete = oldMessage;
          }
        }
      }

      // Persist the replacement first. A database failure must not delete the
      // only panel reference that was working before this setup attempt.
      await savePanelMessage(interaction.guildId, channel.id, sent.id);

      // Attribution is independent from the panel destination. If no channel
      // is configured, preserve the previous behaviour and use the panel channel.
      const attributionChannelId = client.config.attributionChannelId || channel.id;
      const attributionChannel = attributionChannelId === channel.id
        ? channel
        : await interaction.guild.channels.fetch(attributionChannelId).catch(() => null);
      if (!attributionChannel?.isTextBased?.() || !attributionChannel.messages || !attributionChannel.send) {
        throw new Error(`El canal de atribución configurado (${attributionChannelId}) no existe o no admite mensajes.`);
      }

      const attributionMessages = await attributionChannel.messages.fetch({ limit: 50 }).catch(error => {
        client.logger.warn('[Setup] Could not inspect attribution channel: ' + error.message);
        return null;
      });
      const existingAttribution = attributionMessages?.find(message =>
        message.author?.id === client.user.id &&
        message.embeds?.some(embed => embed.title === 'Motor de tickets')
      );
      if (existingAttribution) {
        await existingAttribution.edit({ embeds: [attributionEmbed], components: [] });
      } else {
        await attributionChannel.send({ embeds: [attributionEmbed] });
      }

      // When moving attribution to a dedicated channel, remove the old notice
      // from the panel channel only after the new destination has been updated.
      if (attributionChannel.id !== channel.id) {
        const oldAttributions = await channel.messages.fetch({ limit: 50 }).catch(() => null);
        for (const message of oldAttributions?.values?.() ?? []) {
          if (message.author?.id === client.user.id &&
              message.embeds?.some(embed => embed.title === 'Motor de tickets')) {
            await message.delete().catch(error =>
              client.logger.warn('[Setup] Could not remove old attribution notice: ' + error.message)
            );
          }
        }
      }
      if (previousMessageToDelete) {
        await previousMessageToDelete.delete().catch(error =>
          client.logger.warn(`[Setup] Could not remove previous panel: ${error.message}`)
        );
      }
      await interaction.editReply(client.t('messages.panelSent', { channel: channel.id }));
    } catch (err) {
      client.logger.error('[Setup] Failed to send panel:', err);
      await interaction.editReply(client.t('messages.panelSendFailed'));
    }
  },
};
