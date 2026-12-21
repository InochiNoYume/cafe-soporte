/**
 * Button: tb_open
 * Always the entry point — shown in every ticket panel regardless of type count.
 *
 * Behaviour (only counting the types this member may open, see
 * getTypeAccessRefusal: `cantAccess` and `requiredRoles`):
 *  - Multiple types → show ephemeral select menu (fresh each time, no Discord cache issue)
 *  - Single type, has questions → show questions modal
 *  - Single type, no questions  → open ticket directly
 *  - No type left → the refusal of the first configured type
 */
const {
  ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder,
  StringSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const { typeOption } = require('../../utils/typeOption');
const db = require('../../database');
const { openTicket, getOpenRefusal, getTypeAccessRefusal, refusalText } = require('../../utils/ticketActions');

// How long (ms) the "ticket created" confirmation stays visible before auto-delete
const SUCCESS_DELETE_DELAY = 10_000;

module.exports = {
  customId: 'tb_open',

  async execute(client, interaction) {
    const cfg  = client.config;
    const user = interaction.user;

    // Refuse immediately before showing a type picker or a long form.
    // openTicket() repeats this check at submission to cover race conditions.
    const existingOpenTickets = await db.getOpenTicketsByUser(user.id, interaction.guild.id);
    if (existingOpenTickets.length > 0) {
      return interaction.reply({
        content: refusalText(client, { key: 'messages.ticketLimitReached', vars: { limit: '1' } }),
        flags: MessageFlags.Ephemeral,
      });
    }

    // ── Types this member may open ────────────────────────────────────────────
    // This list is ephemeral, so it can be personal: types blocked by
    // `cantAccess` or missing a `requiredRoles` role are left out. The select
    // handler still runs the full check on the picked type.
    const openable = cfg.ticketTypes.filter(t => t.enabled !== false && !getTypeAccessRefusal(interaction.member, t));

    // If every type is unavailable, preserve the global refusal order
    // (blacklist / blocked roles before type-specific access).
    if (openable.length === 0) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const checkType = cfg.ticketTypes.find(type => type.enabled !== false) ?? null;
      const refusal = await getOpenRefusal(client, interaction.member, checkType)
        ?? { key: 'messages.noAccessToType' };
      return interaction.editReply(refusalText(client, refusal));
    }

    // ── Multiple types → ephemeral select menu ────────────────────────────────
    if (openable.length > 1) {
      const options = openable.map(t => typeOption(t));

      const menu = new StringSelectMenuBuilder()
        .setCustomId('tb_selectType')
        .setPlaceholder(client.t('menus.ticketType'))
        .addOptions(options);

      return interaction.reply({
        content: client.t('messages.selectCategory'),
        components: [new ActionRowBuilder().addComponents(menu)],
        flags: MessageFlags.Ephemeral,
      });
    }

    // ── Single type ───────────────────────────────────────────────────────────
    const ticketType = openable[0];

    // Has questions → show modal (the panel button interaction is consumed by the modal)
    if (ticketType.askQuestions && ticketType.questions?.length > 0) {
      return interaction.showModal(buildQuestionsModal(ticketType));
    }

    // No questions → open directly, show success for 10s then delete
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const { channel, refusal: openRefusal } = await openTicket(client, interaction.guild, user, ticketType, []);
    if (!channel) {
      return interaction.editReply(openRefusal ? refusalText(client, openRefusal) : client.t('messages.ticketCreateFailed'));
    }

    await interaction.editReply(client.t('messages.ticketCreated', { channel: `<#${channel.id}>` }));
    setTimeout(() => interaction.deleteReply().catch(() => null), SUCCESS_DELETE_DELAY);
  },
};

/**
 * Build a Discord modal from a ticket type's question list.
 * @param {object} ticketType
 * @returns {ModalBuilder}
 */
function buildQuestionsModal(ticketType) {
  const modal = new ModalBuilder()
    .setCustomId(`tb_modalQuestions:${ticketType.codeName}`)
    .setTitle(ticketType.name.substring(0, 45));

  const rows = ticketType.questions.slice(0, 5).map((q, i) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        // Index-based custom IDs (q_0 … q_4) guarantee uniqueness — deriving them
        // from the label could collide when two labels normalise to the same string.
        .setCustomId(`q_${i}`)
        .setLabel(q.label.substring(0, 45))
        .setPlaceholder(q.placeholder?.substring(0, 100) ?? '')
        .setStyle(q.style === 'PARAGRAPH' ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setMinLength(q.required === false ? 0 : Math.max(0, Math.min(Number.isInteger(q.minLength) ? q.minLength : 0, 1024)))
        .setMaxLength(Math.max(1, Math.min(Number.isInteger(q.maxLength) ? q.maxLength : 500, 1024)))
        .setRequired(q.required !== false)
    )
  );

  modal.addComponents(...rows);
  return modal;
}

module.exports.buildQuestionsModal = buildQuestionsModal;
