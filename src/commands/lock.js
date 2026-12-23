const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { parseColor } = require('../utils/embeds');
const { performLockChange } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('[STAFF/SUPERVISOR] Bloquea o habilita los mensajes del ticket.')
    .addSubcommand(sub =>
      sub.setName('lock')
        .setDescription('Bloquea el ticket para impedir que el usuario escriba.')
        .addStringOption(opt =>
          opt.setName('reason')
            .setDescription('Motivo del bloqueo (opcional).')
            .setRequired(false)
            .setMaxLength(300)
        )
    )
    .addSubcommand(sub =>
      sub.setName('unlock')
        .setDescription('Desbloquea el ticket y permite volver a escribir.')
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const shouldLock = interaction.options.getSubcommand() === 'lock';
    try {
      const channel = interaction.channel
        ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

      await performLockChange(client, channel, { channel_id: interaction.channelId }, shouldLock, interaction.member);
      if (shouldLock) {
        const reason = interaction.options.getString('reason') ?? null;
        return interaction.editReply({
          embeds: [{
            description: reason
              ? client.t('embeds.locked.withReason', { user: `<@${interaction.user.id}>`, reason })
              : client.t('embeds.locked.description', { user: `<@${interaction.user.id}>` }),
            color: parseColor(client.config.embedColors?.ticketClosed ?? '#6E473B'),
          }],
        });
      }
      return interaction.editReply({
        embeds: [{
          description: client.t('embeds.unlocked.description', { user: `<@${interaction.user.id}>` }),
          color: parseColor(client.config.embedColors?.ticketReopened ?? '#B86B2B'),
        }],
      });
    } catch (error) {
      client.logger.error(`[Lock] No se pudo ${shouldLock ? 'bloquear' : 'desbloquear'} el ticket: ${error.stack ?? error.message}`);
      return interaction.editReply(
        `No se pudo ${shouldLock ? 'bloquear' : 'desbloquear'} el ticket: ${error.message}`
      ).catch(() => null);
    }
  },
};
