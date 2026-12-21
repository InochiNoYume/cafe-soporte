const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('creditos')
    .setDescription('[OWNERBOT] Muestra los créditos y la información de la plataforma.'),

  async execute(client, interaction) {
    if (!client.isOwner(interaction.user)) {
      return interaction.reply({
        content: '◇ Este comando está reservado exclusivamente para OWNERBOT.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(client.config.mainColor || 0xB86B2B)
      .setAuthor({ name: 'CAFÉ SOPORTE · INFORMACIÓN' })
      .setTitle('Créditos')
      .setDescription('Información sobre la plataforma que impulsa el sistema de atención.')
      .addFields(
        { name: 'Bot', value: 'Café Soporte', inline: true },
        { name: 'Motor de tickets', value: '[MSK Ticket Bot by MSK Scripts](https://github.com/MSK-Scripts/discord_ticketbot)', inline: false },
        { name: 'Sitio oficial', value: '[MSK Scripts](https://www.msk-scripts.de/ticketbot)', inline: false },
        { name: 'Repositorio de esta instalación', value: '[Café Soporte](https://github.com/InochiNoYume/cafe-soporte)', inline: false },
      )
      .setFooter({ text: 'Créditos y atribuciones de las tecnologías utilizadas.' })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
