const { EmbedBuilder, MessageFlags } = require('discord.js');
const { createStaffApplication, getStaffApplicationPanel } = require('../../database');
const { parseColor } = require('../../utils/embeds');

module.exports = {
  customId: 'tb_staffApplyModal',
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const panel = await getStaffApplicationPanel(interaction.guildId).catch(() => null);
    if (!panel?.is_open) return interaction.editReply('La convocatoria se cerró mientras completabas el formulario.');
    const experience = interaction.fields.getTextInputValue('experience').trim();
    const motivation = interaction.fields.getTextInputValue('motivation').trim();
    const availability = interaction.fields.getTextInputValue('availability').trim();
    if (!experience || !motivation || !availability) {
      return interaction.editReply('Completa todos los campos antes de enviar la postulación.');
    }
    const reviewChannelId = client.config.staffApplication?.reviewChannelId;
    const reviewChannel = /^\d{17,20}$/.test(String(reviewChannelId ?? ''))
      ? await client.channels.fetch(reviewChannelId).catch(() => null)
      : null;
    if (!reviewChannel?.isTextBased?.() || !reviewChannel.send) {
      client.logger.error('[Postulacion] Falta configurar staffApplication.reviewChannelId o el canal no está disponible.');
      return interaction.editReply('El canal privado de revisión no está configurado. Avisa a un administrador; tu postulación no se ha guardado.');
    }
    let applicationSaved = false;
    try {
      const result = await createStaffApplication({
        guildId: interaction.guildId, userId: interaction.user.id,
        experience, motivation, availability,
      });
      applicationSaved = true;
      const embed = new EmbedBuilder()
        .setAuthor({ name: 'CAFETERÍA HUMILDE  /  NUEVA POSTULACIÓN' })
        .setTitle(`Postulación #${result.lastInsertRowid ?? result.insertId ?? 'registrada'}`)
        .setDescription(`**Postulante:** <@${interaction.user.id}>\n**Usuario:** ${interaction.user.tag}`)
        .addFields(
          { name: 'Experiencia', value: experience.slice(0, 1024), inline: false },
          { name: 'Motivación', value: motivation.slice(0, 1024), inline: false },
          { name: 'Disponibilidad', value: availability.slice(0, 1024), inline: false },
        )
        .setColor(parseColor('#E89B42'))
        .setTimestamp();
      const roleIds = (client.config.staffApplication?.notifyRoleIds ?? []).filter(id => interaction.guild.roles.cache.has(id));
      await reviewChannel.send({
        content: roleIds.map(id => `<@&${id}>`).join(' ') || undefined,
        embeds: [embed],
        allowedMentions: { roles: roleIds, parse: [] },
      });
      return interaction.editReply('Tu postulación fue enviada correctamente. El equipo la revisará cuando sea posible.');
    } catch (error) {
      if (/postulación pendiente/i.test(error.message)) return interaction.editReply(error.message);
      client.logger.error(`[Postulacion] Error al guardar o enviar postulación: ${error.message}`);
      return interaction.editReply(applicationSaved
        ? 'Tu postulación quedó registrada, pero no se pudo notificar al equipo. Avisa a un administrador para que revise el registro.'
        : 'No se pudo guardar tu postulación. Inténtalo nuevamente más tarde.');
    }
  },
};
