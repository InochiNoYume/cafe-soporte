const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getStats, getUserStats } = require('../database');
const { statsEmbed, userStatsEmbed } = require('../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('[STAFF/SUPERVISOR] Consulta tus estadísticas o las de otro miembro del staff.')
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
    const selectedUser = interaction.options.getUser('user') ?? interaction.user;
    const targetMember = await interaction.guild.members.fetch(selectedUser.id).catch(() => null);
    const displayUser = targetMember ?? selectedUser;
    const [stats, guildStats] = await Promise.all([
      getUserStats(selectedUser.id, interaction.guildId),
      getStats(interaction.guildId),
    ]);
    return interaction.editReply({ embeds: [userStatsEmbed(client, displayUser, { ...stats, weeklyTopStaff: guildStats.weeklyTopStaff })] });
  },
};
