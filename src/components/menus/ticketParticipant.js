const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { withTicketActionLock } = require('../../utils/ticketActions');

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
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }
    const userId = interaction.values[0];
    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.reply({ content: client.t('messages.channelNotFound'), flags: MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await withTicketActionLock(channel.id, 'add participant', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket || ticket.status !== 'open') throw new Error(client.t('messages.notATicket'));
        if (userId === ticket.creator_id) throw new Error('El creador ya tiene acceso al ticket.');
        const selectedMember = await interaction.guild.members.fetch(userId).catch(() => null);
        if (!selectedMember) throw new Error('No se pudo encontrar a esa persona en el servidor.');
        if (client.isStaff(selectedMember, client.ticketTypeOf(ticket))) {
          throw new Error('Para dar acceso a otro miembro del equipo, utiliza la opción «Transferir encargado».');
        }
        await channel.permissionOverwrites.edit(userId, {
          ViewChannel: true,
          SendMessages: !ticket.locked,
          SendMessagesInThreads: !ticket.locked,
          ReadMessageHistory: true,
          AttachFiles: true,
          EmbedLinks: true,
        });
      });
      return interaction.editReply({ content: `Se añadió a <@${userId}> al ticket.` });
    } catch (error) {
      client.logger.error('[TicketParticipants/Add] ', error);
      return interaction.editReply({ content: error.message || 'No se pudo añadir a esa persona. Comprueba los permisos del bot.' });
    }
  },
};
