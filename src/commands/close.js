const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../database');
const { performClose } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('close')
    .setDescription('[STAFF/SUPERVISOR] Cierra el ticket actual.')
    .addStringOption(opt =>
      opt.setName('reason').setDescription('Motivo del cierre (opcional).').setRequired(false)
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.editReply(client.t('messages.notATicket'));
    }
    if (ticket.status !== 'open') {
      return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    }

    const closeCfg = client.config.closeOption ?? {};
    if (closeCfg.whoCanCloseTicket === 'STAFFONLY' &&
        !(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }


    // Guarantee a non-null channel object after acknowledging the interaction.
    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);

    if (!channel) {
      return interaction.editReply({ content: client.t('messages.channelNotFound') });
    }

    const reason = interaction.options.getString('reason') ?? null;

    try {
      const closed = await performClose(client, channel, ticket, interaction.user, reason);
      await interaction.editReply({
        content: closed ? 'El ticket se cerró correctamente.' : client.t('messages.ticketAlreadyClosed'),
      }).catch(() => null);
    } catch (error) {
      client.logger.error(`[CloseCommand] ${error.message}`);
      await interaction.editReply({
        content: `No se pudo cerrar el ticket: ${error.message}`,
      }).catch(() => null);
    }
  },
};
