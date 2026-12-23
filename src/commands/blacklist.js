const { parseColor } = require('../utils/embeds');
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { addToBlacklist, removeFromBlacklist, isBlacklisted, getBlacklist } = require('../database');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('blacklist')
    .setDescription('[ADMIN] Gestiona la lista negra de tickets.')
    .addSubcommand(sub =>
      sub.setName('add')
         .setDescription('[ADMIN] Añade a una persona a la lista negra.')
         .addUserOption(o => o.setName('user').setDescription('Persona que se añadirá').setRequired(true))
         .addStringOption(o => o.setName('reason').setDescription('Motivo opcional').setRequired(false).setMaxLength(200))
    )
    .addSubcommand(sub =>
      sub.setName('remove')
         .setDescription('[ADMIN] Quita a una persona de la lista negra.')
         .addUserOption(o => o.setName('user').setDescription('Persona que deseas retirar').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('list')
         .setDescription('[ADMIN] Muestra las personas bloqueadas.')
    ),

  async execute(client, interaction) {
    if (!client.isAdminUser(interaction.member)) {
      return interaction.reply({ content: '◇ Este comando requiere acceso [ADMIN].', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const sub  = interaction.options.getSubcommand();
    const user = interaction.options.getUser('user');

    if (sub === 'add') {
      if (await isBlacklisted(user.id, interaction.guildId)) {
        return interaction.editReply({
          content: client.t('messages.blacklistAlreadyAdded', { user: `<@${user.id}>` }),
        });
      }
      await addToBlacklist({
        userId:  user.id,
        guildId: interaction.guildId,
        reason:  interaction.options.getString('reason') ?? null,
        addedBy: interaction.user.id,
      });
      return interaction.editReply(client.t('messages.blacklistAdded', { user: `<@${user.id}>` }));
    }

    if (sub === 'remove') {
      if (!await isBlacklisted(user.id, interaction.guildId)) {
        return interaction.editReply({
          content: client.t('messages.blacklistNotFound', { user: `<@${user.id}>` }),
          flags: MessageFlags.Ephemeral,
        });
      }
      await removeFromBlacklist(user.id, interaction.guildId);
      return interaction.editReply(client.t('messages.blacklistRemoved', { user: `<@${user.id}>` }));
    }

    if (sub === 'list') {
      const list = await getBlacklist(interaction.guildId);
      if (list.length === 0) {
        return interaction.editReply(client.t('messages.blacklistEmpty'));
      }

      const embed = new EmbedBuilder()
        .setTitle(client.t('embeds.blacklistList.title'))
        .setColor(parseColor(client.config.mainColor ?? '#B86B2B'))
        .setTimestamp()
        .setFooter({ text: client.t('embeds.blacklistList.footer', { count: String(list.length) }) })
        .setDescription(
          list.slice(0, 20).map(entry => {
            const ts = `<t:${Math.floor(entry.added_at / 1000)}:R>`;
            return `<@${entry.user_id}> — von <@${entry.added_by}> ${ts}${entry.reason ? `\n> ${entry.reason}` : ''}`;
          }).join('\n\n')
        );

      return interaction.editReply({ embeds: [embed] });
    }
  },
};
