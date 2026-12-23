const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { withTicketActionLock } = require('../utils/ticketActions');
const { sendTicketEventLog } = require('../utils/ticketLogs');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rename')
    .setDescription('[STAFF/SUPERVISOR] Cambia el nombre del canal del ticket.')
    .addStringOption(opt =>
      opt.setName('name')
         .setDescription('Nuevo nombre para el canal.')
         .setRequired(true)
         .setMinLength(2)
         .setMaxLength(100)
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));

    const newName = interaction.options.getString('name')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    // Input made only of special chars collapses to "" after sanitization.
    // setName('') would throw and we'd otherwise show a false success message.
    if (!newName) {
      return interaction.editReply(client.t('messages.renameEmpty'));
    }

    try {
      await withTicketActionLock(interaction.channelId, 'rename', async () => {
        const fresh = await getTicketByChannel(interaction.channelId);
        if (!fresh || fresh.status !== 'open') {
          throw new Error(client.t('messages.ticketAlreadyClosed'));
        }
        if (!(await client.isStaffIn(interaction.member, interaction.channelId, fresh))) {
          throw new Error(client.t('messages.onlyStaff'));
        }
        await interaction.channel.setName(newName);
      });
      void sendTicketEventLog(client, interaction.channel, ticket, 'renamed', interaction.user.id, { 'Nuevo nombre': newName });
      return interaction.editReply(client.t('messages.ticketRenamed', { name: newName }));
    } catch (err) {
      client.logger.warn(`[Rename] Could not rename channel: ${err.message}`);
      const message = /acción en curso/i.test(err.message)
        ? err.message
        : 'No se pudo cambiar el nombre del canal. Comprueba los permisos del bot o inténtalo más tarde.';
      return interaction.editReply(message);
    }
  },
};
