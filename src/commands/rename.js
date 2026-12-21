const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');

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
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }

    const newName = interaction.options.getString('name')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    // Input made only of special chars collapses to "" after sanitization.
    // setName('') would throw and we'd otherwise show a false success message.
    if (!newName) {
      return interaction.reply({ content: client.t('messages.renameEmpty'), flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await interaction.channel.setName(newName);
      return interaction.editReply(client.t('messages.ticketRenamed', { name: newName }));
    } catch (err) {
      client.logger.warn(`[Rename] Could not rename channel: ${err.message}`);
      return interaction.editReply(
        'No se pudo cambiar el nombre del canal. Comprueba los permisos del bot o inténtalo más tarde.'
      );
    }
  },
};
