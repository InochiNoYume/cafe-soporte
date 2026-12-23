const { ActionRowBuilder, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const { typeOption } = require('../../utils/typeOption');
const { getTicketByChannel } = require('../../database');

module.exports = {
  customId: 'tb_move',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open') return interaction.editReply(client.t('messages.ticketAlreadyClosed'));

    const types = client.config.ticketTypes.filter(t => t.enabled !== false && t.codeName !== ticket.type);
    if (types.length === 0) return interaction.editReply(client.t('messages.noOtherTypes'));

    const menu = new StringSelectMenuBuilder()
      .setCustomId('tb_moveSelect')
      .setPlaceholder(client.t('menus.moveTarget'))
      .addOptions(types.map(typeOption));

    return interaction.editReply({
      content: client.t('messages.selectMoveTargetCurrent', { type: ticket.type }),
      components: [new ActionRowBuilder().addComponents(menu)],
    });
  },
};
