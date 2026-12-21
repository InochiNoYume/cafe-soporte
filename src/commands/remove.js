const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('remove')
    .setDescription('Remove a user from the ticket.')
    .addUserOption(opt =>
      opt.setName('user').setDescription('The user to remove').setRequired(true)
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
      return interaction.reply({
        content: client.t('messages.cannotRemoveCreator'),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (user.id === ticket.claimed_by) {
      return interaction.reply({
        content: 'Transfiere o libera el ticket antes de retirar al encargado.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (member && client.isStaff(member, client.ticketTypeOf(ticket))) {
      return interaction.reply({
        content: 'No puedes retirar el acceso de un miembro del equipo mediante /remove.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) {
      return interaction.reply({ content: client.t('messages.channelNotFound'), flags: MessageFlags.Ephemeral });
    }

    try {
      await channel.permissionOverwrites.delete(user.id);
      await interaction.reply(client.t('messages.userRemoved', { user: `<@${user.id}>` }));
    } catch (err) {
      client.logger.error('[Remove] Error:', err);
      await interaction.reply({ content: client.t('messages.userRemoveFailed'), flags: MessageFlags.Ephemeral });
    }
  },
};
