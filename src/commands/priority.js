const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel, setPriority } = require('../database');
const { updateChannelTopic, refreshTicketMessage, withTicketActionLock, scheduleTicketPresentation } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('priority')
    .setDescription('[STAFF/SUPERVISOR] Cambia la prioridad del ticket actual.')
    .addStringOption(opt =>
      opt.setName('level')
         .setDescription('Nivel de prioridad del ticket.')
         .setRequired(true)
         .addChoices(
           { name: '▽ Baja',    value: 'low'    },
           { name: '◇ Media',   value: 'medium' },
           { name: '◆ Alta',     value: 'high'   },
           { name: '! Urgente', value: 'urgent' },
         )
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    // Guarantee non-null channel
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    if (!channel) {
      return interaction.editReply(client.t('messages.channelNotFound'));
    }

    const priority = interaction.options.getString('level');
    try {
      const updated = await withTicketActionLock(channel.id, 'priority change', async () => {
        const fresh = await getTicketByChannel(interaction.channelId);
        if (!fresh) throw new Error(client.t('messages.notATicket'));
        if (!(await client.isStaffIn(interaction.member, interaction.channelId, fresh))) throw new Error(client.t('messages.onlyStaff'));
        if (fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
        if (fresh.priority === priority) {
          throw new Error(client.t('messages.priorityAlreadySet', { priority: client.t(`priorities.${priority}`) }));
        }

        await setPriority(interaction.channelId, priority);
        const next = { ...fresh, priority };
        scheduleTicketPresentation(client, channel.id, 'Priority', [
          () => updateChannelTopic(channel, next, { priority, claimedBy: fresh.claimed_by ?? null }, client),
          () => refreshTicketMessage(channel, !!fresh.claimed_by, next, { priority, claimedBy: fresh.claimed_by ?? null }, client),
        ]);
        return next;
      });

      const label = client.t(`priorities.${updated.priority}`);
      return interaction.editReply(
        client.t('messages.priorityChanged', { priority: label }) + client.t('messages.topicUpdateWarning')
      );
    } catch (error) {
      client.logger.error(`[Priority] ${error.stack ?? error.message}`);
      return interaction.editReply(`No se pudo cambiar la prioridad: ${error.message}`).catch(() => null);
    }
  },
};
