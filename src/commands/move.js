const {
  SlashCommandBuilder, StringSelectMenuBuilder, ActionRowBuilder, MessageFlags,
} = require('discord.js');
const { typeOption } = require('../utils/typeOption');
const { getTicketByChannel } = require('../database');
const { performMove } = require('../utils/ticketActions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('move')
    .setDescription('[STAFF/SUPERVISOR] Cambia el tipo del ticket sin mover su canal.'),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.editReply(client.t('messages.notATicket'));
    }
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open') {
      return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    }

    const types = client.config.ticketTypes.filter(t => t.enabled !== false && t.codeName !== ticket.type);
    if (types.length === 0) {
      return interaction.editReply(client.t('messages.noOtherTypes'));
    }

    const options = types.map(t => typeOption(t));

    const menu = new StringSelectMenuBuilder()
      .setCustomId('tb_moveSelect')
      .setPlaceholder(client.t('menus.moveTarget'))
      .addOptions(options);

    await interaction.editReply({
      content: client.t('messages.selectMoveTarget'),
      components: [new ActionRowBuilder().addComponents(menu)],
    });
  },
};
