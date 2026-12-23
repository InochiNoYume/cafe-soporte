const { ActionRowBuilder, UserSelectMenuBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { getTicketByChannel } = require('../../database');
const { performPriorityChange, performLockChange } = require('../../utils/ticketActions');
const { parseColor } = require('../../utils/embeds');

module.exports = {
  customId: 'tb_ticketActions',

  async execute(client, interaction) {
    const action = interaction.values?.[0];

    // Modal opening is the acknowledgement. Authorization and ticket state are
    // revalidated when the modal is submitted, avoiding a slow DB round-trip
    // before Discord's interaction deadline.
    if (action === 'note') {
      const modal = new ModalBuilder()
        .setCustomId('tb_ticketNoteModal')
        .setTitle('Añadir nota interna')
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('note_content')
              .setLabel('Nota para el equipo')
              .setPlaceholder('Esta nota solo será visible para el staff.')
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1000)
          )
        );
      return interaction.showModal(modal);
    }

    // These handlers own their authorization checks and acknowledge quickly.
    // Dispatching directly avoids a duplicate ticket lookup + staff check here.
    const componentIds = {
      claim: 'tb_claim',
      unclaim: 'tb_unclaim',
      move: 'tb_move',
      close: 'tb_close',
      reopen: 'tb_reopen',
      delete: 'tb_delete',
    };
    if (componentIds[action]) {
      const component = client.components.get(componentIds[action]);
      if (!component) {
        return interaction.reply({ content: 'Esta acción todavía no está disponible.', flags: MessageFlags.Ephemeral });
      }
      return component.execute(client, interaction);
    }

    // Acknowledge direct actions before SQLite, permission checks or REST calls.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));

    const isStaff = await client.isStaffIn(interaction.member, interaction.channelId, ticket);
    if (!canUseTicketAction(client, ticket, action, isStaff)) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    if (ticket.status !== 'open') {
      return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
    }

    if (action?.startsWith('priority:')) {
      const priority = action.split(':')[1];
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
      try {
        const updated = await performPriorityChange(client, channel, ticket, priority, interaction.member, interaction.message);
        return interaction.editReply(client.t('messages.priorityChanged', { priority: client.t(`priorities.${updated.priority}`) }));
      } catch (error) {
        client.logger.error(`[TicketPriority] ${error.stack ?? error.message}`);
        return interaction.editReply(`No se pudo cambiar la prioridad: ${error.message}`);
      }
    }

    if (action === 'lock' || action === 'unlock') {
      const shouldLock = action === 'lock';
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
      try {
        await performLockChange(client, channel, ticket, shouldLock, interaction.member, interaction.message);
        return interaction.editReply({
          embeds: [{
            description: shouldLock
              ? client.t('embeds.locked.description', { user: `<@${interaction.user.id}>` })
              : client.t('embeds.unlocked.description', { user: `<@${interaction.user.id}>` }),
            color: parseColor(client.config.embedColors?.[shouldLock ? 'ticketClosed' : 'ticketReopened'] ?? '#B86B2B'),
          }],
        });
      } catch (error) {
        client.logger.error(`[TicketLock] ${error.stack ?? error.message}`);
        return interaction.editReply(
          `No se pudo ${shouldLock ? 'bloquear' : 'desbloquear'} el ticket: ${error.message}`
        );
      }
    }

    if (action === 'participant:add' || action === 'participant:remove' || action === 'transfer') {
      const isTransfer = action === 'transfer';
      const isAdd = action === 'participant:add';
      const customId = isTransfer ? 'tb_transferAssignee' : isAdd ? 'tb_participantAdd' : 'tb_participantRemove';
      const menu = new UserSelectMenuBuilder()
        .setCustomId(customId)
        .setPlaceholder(isTransfer ? 'Selecciona al nuevo encargado' : isAdd ? 'Selecciona a quién añadir' : 'Selecciona a quién quitar')
        .setMinValues(1)
        .setMaxValues(1);
      return interaction.editReply({
        content: isTransfer
          ? 'Selecciona un miembro del equipo autorizado para recibir el ticket.'
          : isAdd
            ? 'Selecciona a la persona que tendrá acceso al ticket.'
            : 'Selecciona a la persona a la que se retirará el acceso.',
        components: [new ActionRowBuilder().addComponents(menu)],
      });
    }

    return interaction.editReply('Acción no reconocida.');
  }
};

/** Allow the configured non-staff close/reopen flow, while keeping every
 * administrative ticket action restricted to staff. */
function canUseTicketAction(client, ticket, action, isStaff) {
  if (isStaff) return true;
  if (action === 'close') {
    return ticket.status === 'open' && client.config.closeOption?.whoCanCloseTicket === 'EVERYONE';
  }
  if (action === 'reopen') {
    return ticket.status === 'closed' &&
      (client.config.reopenOption?.whoCanReopen ?? 'STAFFONLY') === 'EVERYONE';
  }
  return false;
}

module.exports.canUseTicketAction = canUseTicketAction;
