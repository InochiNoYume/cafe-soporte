const { SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, MessageFlags } = require('discord.js');
const { getStaffApplicationPanel, saveStaffApplicationPanel } = require('../database');
const { parseColor } = require('../utils/embeds');

function applicationEmbed(isOpen) {
  const embed = new EmbedBuilder()
    .setAuthor({ name: 'CAFETERÍA HUMILDE  /  EQUIPO' })
    .setTitle(isOpen ? 'Postulaciones abiertas' : 'Postulaciones cerradas')
    .setDescription(isOpen
      ? 'Estamos buscando personas que quieran formar parte del equipo de Cafetería Humilde. Si te interesa ayudar a la comunidad, completa tu postulación mediante el botón de abajo.\n\nLas solicitudes serán revisadas por el equipo responsable.'
      : 'Por el momento no estamos recibiendo nuevas postulaciones. Agradecemos tu interés en formar parte del equipo. Cuando se abra una nueva convocatoria, este panel será actualizado.')
    .setColor(parseColor(isOpen ? '#F2B857' : '#3B2216'))
    .setFooter({ text: 'Cafetería Humilde · Selección del equipo' })
    .setTimestamp();
  return embed;
}

function applicationComponents(isOpen, formUrl) {
  if (!isOpen) return [];
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Abrir formulario de postulación')
      .setStyle(ButtonStyle.Link)
      .setURL(formUrl)
  )];
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('postulacion')
    .setDescription('[ADMIN] Gestiona el panel de postulaciones del staff.')
    .addSubcommand(sub => sub.setName('abrir').setDescription('Abre la convocatoria y publica el panel.'))
    .addSubcommand(sub => sub.setName('cerrar').setDescription('Cierra la convocatoria y actualiza el panel.')),

  async execute(client, interaction) {
    if (!client.isAdminUser(interaction.member) && !client.isSupervisor(interaction.member)) {
      return interaction.reply({ content: 'Este comando requiere acceso [ADMIN].', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const cfg = client.config.staffApplication ?? {};
    const channelId = cfg.channelId;
    const formUrl = String(cfg.formUrl ?? '').trim();
    if (!/^\d{17,20}$/.test(String(channelId ?? ''))) {
      return interaction.editReply('Configura staffApplication.channelId en config.jsonc con el ID del canal público de postulaciones.');
    }
    const isOpen = interaction.options.getSubcommand() === 'abrir';
    if (isOpen) {
      let parsed;
      try { parsed = new URL(formUrl); } catch { parsed = null; }
      if (!parsed || parsed.protocol !== 'https:' || !/(^|\.)docs\.google\.com$/i.test(parsed.hostname) || !parsed.pathname.includes('/forms/')) {
        return interaction.reply({ content: 'Configura STAFF_APPLICATION_FORM_URL con el enlace HTTPS de Google Forms antes de abrir la convocatoria.', flags: MessageFlags.Ephemeral });
      }
    }
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased?.() || !channel.send) {
      return interaction.editReply('No se encontró el canal de postulaciones o no permite enviar mensajes.');
    }
    const previous = await getStaffApplicationPanel(interaction.guildId).catch(() => null);
    let message = previous?.channel_id === channel.id
      ? await channel.messages.fetch(previous.message_id).catch(() => null)
      : null;
    try {
      if (message?.author?.id === client.user.id) {
        await message.edit({ embeds: [applicationEmbed(isOpen)], components: applicationComponents(isOpen, formUrl) });
      } else {
        message = await channel.send({ embeds: [applicationEmbed(isOpen)], components: applicationComponents(isOpen) });
      }
      await saveStaffApplicationPanel(interaction.guildId, channel.id, message.id, isOpen);
      return interaction.editReply(isOpen
        ? `La convocatoria de staff está abierta en <#${channel.id}>.`
        : `La convocatoria de staff está cerrada en <#${channel.id}>.`);
    } catch (error) {
      client.logger.error(`[Postulacion] No se pudo actualizar el panel: ${error.message}`);
      return interaction.editReply('No se pudo actualizar el panel de postulaciones. Comprueba los permisos del bot.');
    }
  },
};
