/**
 * Select Menu: tb_moveSelect
 * Handles the actual move after staff selected a target ticket type.
 */
const { MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performMove } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_moveSelect',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }

    const newTypeCode = interaction.values[0];
    const newType = client.config.ticketTypes.find(type => type.codeName === newTypeCode);
    if (!newType || newType.enabled === false) {
      return interaction.editReply(client.t('messages.unknownTicketType'));
    }
    if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    if (ticket.type === newTypeCode) return interaction.editReply(client.t('messages.alreadyThisType'));

    const channel = interaction.channel
      ?? await client.channels.fetch(interaction.channelId).catch(() => null);
    if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

    try {
      await performMove(client, channel, ticket, newType, interaction.user);
      return interaction.editReply(client.t('messages.movedTo', { type: newType.name }));
    } catch (error) {
      client.logger.error('[Move] ', error);
      return interaction.editReply(`No se pudo cambiar el tipo: ${error.message}`);
    }
  },
};
