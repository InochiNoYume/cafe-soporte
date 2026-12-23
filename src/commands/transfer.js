const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { performTransfer } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('transfer')
    .setDescription('[STAFF/SUPERVISOR] Transfiere un ticket reclamado a otro miembro autorizado.')
    .addUserOption(option =>
      option.setName('user')
        .setDescription('Miembro del equipo que recibirá el ticket.')
        .setRequired(true)
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const target = interaction.options.getUser('user', true);
      const channel = interaction.channel
        ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

      await performTransfer(client, channel, { channel_id: interaction.channelId }, target.id, interaction.user.id);
      return interaction.editReply(`El ticket fue transferido a <@${target.id}>.`);
    } catch (error) {
      client.logger.error(`[Transfer] ${error.stack ?? error.message}`);
      return interaction.editReply(`No se pudo transferir el ticket: ${error.message}`).catch(() => null);
    }
  },
};
