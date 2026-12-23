/**
 * Modal: tb_modalRate:{rating}:{ticketId}
 * Submitted after the user picked a star rating and (optionally) wrote a comment.
 */
const { EmbedBuilder, MessageFlags } = require('discord.js');
const { getRating, addRating, getTicketById } = require('../../database');
const { parseColor } = require('../../utils/embeds');
const { sendTicketEventLog } = require('../../utils/ticketLogs');

function formatRatingLabel(client, rating) {
  const score = Number(rating);
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new RangeError('La valoración debe estar entre 1 y 5.');
  const translated = String(client.t(`ratings.${score}`)).replace(/^[★☆\s]+/, '').trim();
  return `${'★'.repeat(score)}${'☆'.repeat(5 - score)} ${translated}`;
}

module.exports = {
  formatRatingLabel,
  customId: 'tb_modalRate',

  async execute(client, interaction) {
    // Modal submissions are not component interactions: acknowledge them with
    // deferReply/editReply, never update(), which is unavailable on this type.
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const [, ratingStr, ticketIdStr] = interaction.customId.split(':');
    const rating   = parseInt(ratingStr,   10);
    const ticketId = parseInt(ticketIdStr, 10);

    if (isNaN(rating) || rating < 1 || rating > 5 || isNaN(ticketId)) {
      return interaction.editReply({ content: client.t('messages.notInvalidRating') });
    }

    // Same rule as the rating buttons: re-checked here because a modal submit
    // is its own interaction.
    const ticket = await getTicketById(ticketId);
    if (!ticket || ticket.creator_id !== interaction.user.id) {
      return interaction.editReply({ content: client.t('messages.onlyCreatorCanRate') });
    }

    if (await getRating(ticketId)) {
      return interaction.editReply({ content: client.t('messages.alreadyRated') });
    }

    const rawComment = interaction.fields.getTextInputValue('rate_comment')?.trim();
    const comment    = rawComment ? rawComment : null;

    try {
      await addRating(ticketId, interaction.user.id, rating, comment, ticket.claimed_by ?? ticket.closed_by ?? null);
    } catch (error) {
      // The UNIQUE(ticket_id) constraint is the final arbiter when two modal
      // submissions race. Report the losing submission as already rated rather
      // than a generic database failure.
      const code = String(error.code ?? error.errno ?? '');
      const message = String(error.message ?? '');
      if (code === '23505' || code === 'SQLITE_CONSTRAINT_UNIQUE' ||
          code === 'ER_DUP_ENTRY' || /unique constraint|duplicate entry/i.test(message)) {
        return interaction.editReply({ content: client.t('messages.alreadyRated') });
      }
      client.logger.error(`[Rating] Could not save ticket #${ticketId}: ${error.message}`);
      return interaction.editReply({
        content: 'No se pudo guardar tu valoración. Inténtalo nuevamente más tarde.',
      });
    }

    const label = formatRatingLabel(client, rating);
    const ratedTicketChannel = await client.channels.fetch(ticket.channel_id).catch(() => null);
    if (ratedTicketChannel) {
      void sendTicketEventLog(client, ratedTicketChannel, ticket, 'rated', interaction.user.id, {
        Valoración: `${rating}/5`, 'Staff valorado': ticket.claimed_by ?? ticket.closed_by ?? 'Sin responsable',
      });
    }

    await interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setTitle(client.t('embeds.ratingReceived.title'))
          .setDescription(client.t('embeds.ratingReceived.description', { label }))
          .setColor(parseColor(client.config.embedColors?.ratingReceived || client.config.mainColor))
          .setTimestamp(),
      ],
      components: [],
    }).catch(error => client.logger.warn(`[Rating] Could not acknowledge saved rating: ${error.message}`));

    const ratingsChannelId = client.config.ratingSystem?.ratingsChannelId;
    if (ratingsChannelId) {
      const ratingsChannel = await client.channels.fetch(ratingsChannelId).catch(() => null);
      if (ratingsChannel) {
        // The ticket carries the type; the config carries its display name. A ticket
        // whose type was removed from the config still has to render, so fall back
        // to the raw code name instead of dropping the field.
        const ticket      = await getTicketById(ticketId).catch(() => null);
        const ticketType  = ticket
          ? client.config.ticketTypes?.find(t => t.codeName === ticket.type)
          : null;
        const categoryName = ticketType?.name || ticket?.type || null;

        const embed = new EmbedBuilder()
          .setTitle(client.t('embeds.ratingPost.title', { count: String(ticketId) }))
          .addFields(
            { name: client.t('embeds.ratingPost.userField'),   value: `<@${interaction.user.id}>`, inline: true },
            { name: client.t('embeds.ratingPost.ratingField'), value: label,                       inline: true },
            { name: 'Staff valorado', value: ticket?.claimed_by || ticket?.closed_by ? `<@${ticket.claimed_by ?? ticket.closed_by}>` : 'Sin responsable registrado', inline: true },
          )
          .setThumbnail(interaction.user.displayAvatarURL({ size: 128 }))
          .setColor(parseColor(client.config.embedColors?.ratingPost || client.config.embedColors?.ratingRequest || client.config.mainColor))
          .setTimestamp();

        if (categoryName) {
          embed.addFields({
            name:   client.t('embeds.ratingPost.categoryField'),
            value:  categoryName,
            inline: true,
          });
        }

        if (comment) {
          embed.addFields({ name: client.t('ratings.commentField'), value: comment, inline: false });
        }

        await ratingsChannel.send({ embeds: [embed] })
          .catch(err => client.logger.warn(`[Rating] Could not post: ${err.message}`));
      } else {
        client.logger.warn(`[Rating] ratingsChannelId "${ratingsChannelId}" not found.`);
      }
    }
  },
};
