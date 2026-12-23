const { MessageFlags } = require('discord.js');
const { getTicketByChannel, addNote } = require('../../database');
const { withTicketActionLock } = require('../../utils/ticketActions');
const { sendTicketEventLog } = require('../../utils/ticketLogs');

module.exports = {
  customId: 'tb_ticketNoteModal',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const content = interaction.fields.getTextInputValue('note_content').trim();
    if (!content) return interaction.editReply('La nota no puede estar vacía.');

    try {
      await withTicketActionLock(interaction.channelId, 'note', async () => {
        const ticket = await getTicketByChannel(interaction.channelId);
        if (!ticket) throw new Error(client.t('messages.notATicket'));
        if (ticket.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
        if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
          throw new Error(client.t('messages.onlyStaff'));
        }
        await addNote(ticket.id, interaction.user.id, content);
        void sendTicketEventLog(client, interaction.channel, ticket, 'note_added', interaction.user.id, { Nota: 'Se añadió una nota interna (contenido privado).' });
      });
      return interaction.editReply('Nota interna guardada. No se mostrará al usuario.');
    } catch (error) {
      client.logger.error(`[TicketNote] ${error.message}`);
      return interaction.editReply(`No se pudo guardar la nota: ${error.message}`);
    }
  },
};
