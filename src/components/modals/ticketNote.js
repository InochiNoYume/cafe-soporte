const { MessageFlags } = require('discord.js');
const { getTicketByChannel, addNote } = require('../../database');

module.exports = {
  customId: 'tb_ticketNoteModal',

  async execute(client, interaction) {
    if (!(await client.isStaffIn(interaction.member, interaction.channelId))) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }

    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket || ticket.status !== 'open') {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }

    const content = interaction.fields.getTextInputValue('note_content').trim();
    if (!content) {
      return interaction.reply({ content: 'La nota no puede estar vacía.', flags: MessageFlags.Ephemeral });
    }

    try {
      await addNote(ticket.id, interaction.user.id, content);
      return interaction.reply({ content: 'Nota interna guardada. No se mostrará al usuario.', flags: MessageFlags.Ephemeral });
    } catch (error) {
      client.logger.error(`[TicketNote] ${error.message}`);
      return interaction.reply({
        content: `No se pudo guardar la nota: ${error.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
