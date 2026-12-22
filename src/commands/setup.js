const {
  SlashCommandBuilder,
  MessageFlags,
} = require('discord.js');
const { buildTicketPanel } = require('../utils/panel');
const { getPanelMessage, savePanelMessage } = require('../database');

async function findBotEmbedMessage(channel, botId, title) {
  let before;
  const visited = new Set();
  // Avoid an unbounded history scan in busy attribution channels.
  for (let page = 0; page < 20; page++) {
    const options = { limit: 100 };
    if (before) options.before = before;
    const batch = await channel.messages.fetch(options);
    if (!batch.size) return null;
    const found = batch.find(message =>
      message.author?.id === botId &&
      message.embeds?.some(embed => embed.title === title)
    );
    if (found) return found;
    const oldest = batch.last()?.id;
    if (!oldest || visited.has(oldest) || batch.size < 100) return null;
    visited.add(oldest);
    before = oldest;
  }
  return null;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('[ADMIN] Publica o actualiza el panel de tickets en el canal configurado.'),

  async execute(client, interaction) {
    if (!client.isAdminUser(interaction.member)) {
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

      let existingAttribution = null;
      try {
        existingAttribution = await findBotEmbedMessage(attributionChannel, client.user.id, 'Motor de tickets');
      } catch (error) {
        client.logger.warn('[Setup] Could not inspect attribution channel: ' + error.message);
      }
      if (existingAttribution) {
        await existingAttribution.edit({ embeds: [attributionEmbed], components: [] });
      } else {
        await attributionChannel.send({ embeds: [attributionEmbed] });
      }

      // When moving attribution to a dedicated channel, remove the old notice
      // from the panel channel only after the new destination has been updated.
      if (attributionChannel.id !== channel.id) {
        let oldAttribution = null;
        try {
          while ((oldAttribution = await findBotEmbedMessage(channel, client.user.id, 'Motor de tickets'))) {
            await oldAttribution.delete();
          }
        } catch (error) {
          client.logger.warn('[Setup] Could not remove every old attribution notice: ' + error.message);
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
