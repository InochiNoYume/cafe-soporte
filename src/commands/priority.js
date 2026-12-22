const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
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
      const ticket = await getTicketByChannel(interaction.channelId);
      if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
      if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
        return interaction.editReply(client.t('messages.onlyStaff'));
      }
      const channel = interaction.channel
        ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

      const updated = await performPriorityChange(
        client, channel, ticket, interaction.options.getString('level'), interaction.member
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
