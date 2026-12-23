const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags } = require('discord.js');
const { getStaffApplicationPanel } = require('../../database');

module.exports = {
  customId: 'tb_staffApply',
  async execute(client, interaction) {
    const panel = await getStaffApplicationPanel(interaction.guildId).catch(() => null);
    if (!panel?.is_open || panel.message_id !== interaction.message?.id) {
      return interaction.reply({ content: 'La convocatoria está cerrada o este panel ya no está vigente.', flags: MessageFlags.Ephemeral });
    }
    const modal = new ModalBuilder()
      .setCustomId('tb_staffApplyModal')
      .setTitle('Postulación al staff')
      .addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder()
          .setCustomId('experience').setLabel('Experiencia en comunidades o staff')
          .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(900)),
        new ActionRowBuilder().addComponents(new TextInputBuilder()
          .setCustomId('motivation').setLabel('¿Por qué quieres unirte al equipo?')
          .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(900)),
        new ActionRowBuilder().addComponents(new TextInputBuilder()
          .setCustomId('availability').setLabel('Disponibilidad semanal')
          .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200))
      );
    return interaction.showModal(modal);
  },
};
