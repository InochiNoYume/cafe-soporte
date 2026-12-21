const { ActionRowBuilder, UserSelectMenuBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { getTicketByChannel, setPriority, lockTicket, unlockTicket } = require('../../database');
const { updateChannelTopic, refreshTicketMessage, editParticipantAccess, withTicketActionLock } = require('../../utils/ticketActions');

module.exports = {
  customId: 'tb_ticketActions',

  async execute(client, interaction) {
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) {
      return interaction.reply({ content: client.t('messages.notATicket'), flags: MessageFlags.Ephemeral });
    }

    const action = interaction.values?.[0];
    const isStaff = await client.isStaffIn(interaction.member, interaction.channelId, ticket);
    if (!canUseTicketAction(client, ticket, action, isStaff)) {
      return interaction.reply({ content: client.t('messages.onlyStaff'), flags: MessageFlags.Ephemeral });
    }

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

    if (ticket.status !== 'open') {
      return interaction.reply({ content: client.t('messages.ticketAlreadyClosed'), flags: MessageFlags.Ephemeral });
    }

    if (action?.startsWith('priority:')) {
      const priority = action.split(':')[1];
      if (!['low', 'medium', 'high', 'urgent'].includes(priority)) {
        return interaction.reply({ content: 'La prioridad seleccionada no es válida.', flags: MessageFlags.Ephemeral });
      }
      if (ticket.priority === priority) {
        return interaction.reply({ content: 'El ticket ya tiene esa prioridad.', flags: MessageFlags.Ephemeral });
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

      try {
        await withTicketActionLock(channel.id, 'priority change', async () => {
          const fresh = await getTicketByChannel(interaction.channelId);
          if (!fresh || fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
          if (fresh.priority === priority) throw new Error('El ticket ya tiene esa prioridad.');
          await setPriority(fresh.channel_id, priority);
          const updated = { ...fresh, priority };
          await updateChannelTopic(channel, updated, { priority, claimedBy: fresh.claimed_by ?? null }, client);
          await refreshTicketMessage(channel, !!fresh.claimed_by, updated, { priority }, client);
        });
        return interaction.editReply(`Prioridad actualizada: ${client.t(`priorities.${priority}`)}.`);
      } catch (error) {
        client.logger.error(`[TicketPriority] ${error.message}`);
        return interaction.editReply(`No se pudo cambiar la prioridad: ${error.message}`);
      }
    }

    if (action === 'lock' || action === 'unlock') {
      const shouldLock = action === 'lock';
      if (!!ticket.locked === shouldLock) {
        return interaction.reply({
          content: shouldLock ? client.t('messages.alreadyLocked') : client.t('messages.notLocked'),
          flags: MessageFlags.Ephemeral,
        });
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const channel = interaction.channel ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));

      try {
        await withTicketActionLock(channel.id, shouldLock ? 'lock' : 'unlock', async () => {
          const fresh = await getTicketByChannel(interaction.channelId);
          if (!fresh || fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
          if (!!fresh.locked === shouldLock) {
            throw new Error(shouldLock ? client.t('messages.alreadyLocked') : client.t('messages.notLocked'));
          }
          await editParticipantAccess(client, channel, fresh, { SendMessages: !shouldLock }, { strict: true });
          try {
            if (shouldLock) await lockTicket(fresh.channel_id);
            else await unlockTicket(fresh.channel_id);
          } catch (error) {
            await editParticipantAccess(client, channel, fresh, { SendMessages: shouldLock }, { strict: true })
              .catch(rollbackError => client.logger.error(`[TicketLock] Permission rollback failed: ${rollbackError.message}`));
            throw error;
          }
          const updated = { ...fresh, locked: shouldLock ? 1 : 0 };
          await refreshTicketMessage(channel, !!fresh.claimed_by, updated, { locked: updated.locked }, client);
        });
        return interaction.editReply(shouldLock ? 'La conversación quedó bloqueada.' : 'La conversación quedó desbloqueada.');
      } catch (error) {
        client.logger.error(`[TicketLock] ${error.message}`);
        return interaction.editReply(`No se pudo ${shouldLock ? 'bloquear' : 'desbloquear'} el ticket: ${error.message}`);
      }
    }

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

    if (action === 'participant:add' || action === 'participant:remove' || action === 'transfer') {
      const isTransfer = action === 'transfer';
      const isAdd = action === 'participant:add';
      const customId = isTransfer ? 'tb_transferAssignee' : isAdd ? 'tb_participantAdd' : 'tb_participantRemove';
      const menu = new UserSelectMenuBuilder()
        .setCustomId(customId)
        .setPlaceholder(isTransfer ? 'Selecciona al nuevo encargado' : isAdd ? 'Selecciona a quién añadir' : 'Selecciona a quién quitar')
        .setMinValues(1)
        .setMaxValues(1);
      return interaction.reply({
        content: isTransfer
          ? 'Selecciona un miembro del equipo autorizado para recibir el ticket.'
          : isAdd
            ? 'Selecciona a la persona que tendrá acceso al ticket.'
            : 'Selecciona a la persona a la que se retirará el acceso.',
        components: [new ActionRowBuilder().addComponents(menu)],
        flags: MessageFlags.Ephemeral,
      });
    }

    return interaction.reply({ content: 'Acción no reconocida.', flags: MessageFlags.Ephemeral });
  },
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
