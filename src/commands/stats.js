const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getStats, getUserStats } = require('../database');
const { statsEmbed, userStatsEmbed } = require('../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('[STAFF/SUPERVISOR] Muestra estadísticas de tickets.')
    .addUserOption(opt =>
      opt.setName('user')
         .setDescription('Consulta las estadísticas de una persona.')
         .setRequired(false)
    ),

  async execute(client, interaction) {
    if (!client.isAnyStaff(interaction.member)) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const targetUser = interaction.options.getUser('user');

    if (targetUser) {
      const stats = await getUserStats(targetUser.id, interaction.guildId);
      return interaction.editReply({ embeds: [userStatsEmbed(client, targetUser, stats)] });
    }

    const stats = await getStats(interaction.guildId);
    return interaction.editReply({ embeds: [statsEmbed(client, stats)] });
  },
};
