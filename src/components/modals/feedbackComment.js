/**
 * Modal: tb_modalFeedbackComment:{channelId}:{messageId}
 * Submitted from the "Comment Feedback" message context menu.
 */
const { EmbedBuilder, MessageFlags } = require('discord.js');

const {
  isRatingMessage, canCommentFeedback, commentFieldName, upsertComment,
} = require('../../utils/feedbackComments');

module.exports = {
  customId: 'tb_modalFeedbackComment',

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const [, channelId, messageId] = interaction.customId.split(':');

    const channel = await client.channels.fetch(channelId).catch(() => null);
    const message = channel ? await channel.messages.fetch(messageId).catch(() => null) : null;

    if (!message || !isRatingMessage(client, message)) {
      return interaction.editReply(client.t('messages.feedbackNotARating'));
    }

    // Re-checked on submit: the member could have lost the role while the modal was open.
    if (!canCommentFeedback(client, interaction.member)) {
      return interaction.editReply(client.t('messages.feedbackCommentNoPermission'));
    }

    const text = interaction.fields.getTextInputValue('feedback_comment')?.trim();
    if (!text) {
      return interaction.editReply(client.t('messages.feedbackCommentEmpty'));
    }

    const embedData = message.embeds[0].toJSON();
    const fieldName = commentFieldName(client, interaction.member);
    const fields    = upsertComment(embedData, fieldName, text);

    if (!fields) {
      return interaction.editReply(client.t('messages.feedbackCommentFull'));
    }

    const embed = EmbedBuilder.from(embedData).setFields(fields);

    try {
      await message.edit({ embeds: [embed] });
    } catch (err) {
      client.logger.warn(`[Feedback] Could not edit rating message ${messageId}: ${err.message}`);
      return interaction.editReply(client.t('messages.feedbackCommentFailed'));
    }

    client.logger.info(`[Feedback] ${interaction.user.tag} commented on rating message ${messageId}`);

    await interaction.editReply(client.t('messages.feedbackCommentSaved'));
  },
};
