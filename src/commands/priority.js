const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { performPriorityChange } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('priority')
    .setDescription('[STAFF/SUPERVISOR] Cambia la prioridad del ticket actual.')
    .addStringOption(opt =>
      opt.setName('level')
        .setDescription('Nivel de prioridad del ticket.')
        .setRequired(true)
        .addChoices(
          { name: '🟢 Baja', value: 'low' },
          { name: '🟡 Media', value: 'medium' },
          { name: '🟠 Alta', value: 'high' },
          { name: '🔴 Urgente', value: 'urgent' },
        )
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const channel = interaction.channel
        ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

      const updated = await performPriorityChange(
        client, channel, { channel_id: interaction.channelId }, interaction.options.getString('level'), interaction.member
      );
      return interaction.editReply(
        client.t('messages.priorityChanged', { priority: client.t(`priorities.${updated.priority}`) })
      );
    } catch (error) {
      client.logger.error(`[Priority] ${error.stack ?? error.message}`);
      return interaction.editReply(`No se pudo cambiar la prioridad: ${error.message}`).catch(() => null);
    }
  },
};
