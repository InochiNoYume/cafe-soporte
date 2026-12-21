const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');

async function authorize(client, interaction) {
  if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
    await interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    return null;
  }
  const ticket = await getTicketByChannel(interaction.channelId);
  if (!ticket || ticket.status !== 'open') {
    await interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    return null;
  }
  return ticket;
}

module.exports = {
  customId: 'tb_participantAdd',
  async execute(client, interaction) {
    const ticket = await authorize(client, interaction);
    if (!ticket) return;
    const userId = interaction.values[0];
    if (userId === ticket.creator_id) {
      return interaction.reply({ content: 'El creador ya tiene acceso al ticket.', flags: MessageFlags.Ephemeral });
    }
    try {
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.reply({ content: client.t('messages.channelNotFound'), flags: MessageFlags.Ephemeral });
      await channel.permissionOverwrites.edit(userId, {
        ViewChannel: true,
        SendMessages: !ticket.locked,
        ReadMessageHistory: true,
      });
      return interaction.reply({ content: `Se añadió a <@${userId}> al ticket.`, flags: MessageFlags.Ephemeral });
    } catch (error) {
      client.logger.error('[TicketParticipants/Add] ', error);
      return interaction.reply({ content: 'No se pudo añadir a esa persona. Comprueba los permisos del bot.', flags: MessageFlags.Ephemeral });
    }
  },
};

