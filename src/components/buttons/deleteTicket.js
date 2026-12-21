const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const { getTicketByChannel } = require('../../database');

module.exports = {
  customId: 'tb_delete',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('tb_deleteConfirm')
        .setLabel(client.t('buttons.deleteConfirm'))
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('tb_deleteCancel')
        .setLabel(client.t('buttons.deleteCancel'))
        .setStyle(ButtonStyle.Secondary)
    );

    return interaction.editReply({
      content: client.t('messages.deleteConfirmPrompt'),
      components: [row],
    });
  },
};
