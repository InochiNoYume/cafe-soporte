const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('add')
    .setDescription('Add a user to the ticket.')
    .addUserOption(opt =>
      opt.setName('user').setDescription('The user to add').setRequired(true)
    ),

  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }

    if (ticket.status !== 'open') {
      return interaction.reply({ content: client.t('messages.ticketAlreadyClosed'), flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user');
    if (user.id === ticket.creator_id) {
      return interaction.reply({ content: 'El creador ya tiene acceso al ticket.', flags: MessageFlags.Ephemeral });
    }
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (!member) {
      return interaction.reply({ content: 'No se pudo encontrar a esa persona en el servidor.', flags: MessageFlags.Ephemeral });
    }
    if (client.isStaff(member, client.ticketTypeOf(ticket))) {
      return interaction.reply({
        content: 'No puedes añadir a otro miembro del equipo como participante. Utiliza «Transferir encargado» si corresponde.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) {
      return interaction.reply({ content: client.t('messages.channelNotFound'), flags: MessageFlags.Ephemeral });
    }

    try {
      // A locked ticket stays read-only in both the channel and its threads.
      await channel.permissionOverwrites.edit(user.id, {
        ViewChannel: true,
        SendMessages: !ticket.locked,
        SendMessagesInThreads: !ticket.locked,
        ReadMessageHistory: true,
        AttachFiles: true,
        EmbedLinks: true,
      });
      await interaction.reply(client.t('messages.userAdded', { user: `<@${user.id}>` }));
    } catch (err) {
      client.logger.error('[Add] Error:', err);
      await interaction.reply({ content: client.t('messages.userAddFailed'), flags: MessageFlags.Ephemeral });
    }
  },
};
