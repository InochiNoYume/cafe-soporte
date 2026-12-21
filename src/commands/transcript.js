const { MessageFlags, AttachmentBuilder } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { generateTranscript } = require('../utils/transcript');
const { buildTranscriptFile } = require('../utils/ticketActions');

module.exports = {
  data: new (require('discord.js').SlashCommandBuilder)()
    .setName('transcript')
    .setDescription('[STAFF/SUPERVISOR] Genera la transcripción HTML del ticket y la envía al canal de registros.'),

  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const logsEnabled = client.config.logs === true && client.config.logsChannelId;
    if (!logsEnabled) {
      return interaction.editReply('Los registros están desactivados o no se ha configurado LOGS_CHANNEL_ID. No se enviará la transcripción por otro medio.');
    }

    try {
      const logChannel = await interaction.guild.channels.fetch(client.config.logsChannelId).catch(() => null);
      if (!logChannel?.isTextBased?.() || !logChannel.send) {
        return interaction.editReply('El canal de registros no existe o no admite mensajes. Configura LOGS_CHANNEL_ID.');
      }

      const html = await generateTranscript(
        interaction.channel, ticket, interaction.guild.name,
        client.config.transcriptDesign, null, client.config.transcriptLang, client.config.mainColor,
      );
      const file = buildTranscriptFile(client, ticket, html);
      if (!file) {
        return interaction.editReply('La transcripción supera el límite de tamaño permitido para adjuntos de Discord. No se envió por MD ni a otro canal.');
      }

      await logChannel.send({
        content: `Transcripción solicitada por <@${interaction.user.id}> para el ticket #${ticket.id} (${interaction.channel.name}).`,
        files: [file],
      });
      await interaction.editReply(`Transcripción enviada a <#${logChannel.id}>.`);
    } catch (err) {
      client.logger.error('[Transcript] Error:', err);
      await interaction.editReply('No se pudo enviar la transcripción al canal de registros. Revisa los permisos y vuelve a intentarlo.');
    }
  },
};
