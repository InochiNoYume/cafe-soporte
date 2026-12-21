/**
 * Command: /broadcast
 * Sends a message to all open ticket channels.
 * Optionally filtered by ticket type.
 * Staff-only.
 */
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { getAllOpenTickets } = require('../database');
const { parseColor } = require('../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('broadcast')
    .setDescription('[STAFF/SUPERVISOR] Envía un aviso a los tickets abiertos.')
    .addStringOption(opt =>
      opt
        .setName('message')
        .setDescription('Mensaje que se enviará')
        .setRequired(true)
        .setMaxLength(2000)
    )
    .addStringOption(opt =>
      opt
        .setName('type')
        .setDescription('Limita el aviso a un tipo de ticket')
        .setRequired(false)
    )
    .addBooleanOption(opt =>
      opt
        .setName('embed')
        .setDescription('Envía el aviso como embed')
        .setRequired(false)
    ),

  async execute(client, interaction) {
    if (!client.isAnyStaff(interaction.member)) {
      return interaction.reply({
        content: client.t('messages.noPermission'),
        flags: MessageFlags.Ephemeral,
      });
    }

    const message    = interaction.options.getString('message', true);
    const typeFilter = interaction.options.getString('type') ?? null;
    const asEmbed    = interaction.options.getBoolean('embed') ?? true;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Only tickets the sender is staff for: type-specific staff must not be able
    // to post into another type's tickets (which they cannot even see).
    const tickets = (await getAllOpenTickets(interaction.guildId, typeFilter))
      .filter(ticket => client.isStaff(interaction.member, client.ticketTypeOf(ticket)));

    if (tickets.length === 0) {
      return interaction.editReply(client.t('messages.broadcastNoTickets'));
    }

    let sent   = 0;
    let failed = 0;

    for (const ticket of tickets) {
      try {
        const channel = await client.channels.fetch(ticket.channel_id).catch(() => null);
        if (!channel) { failed++; continue; }

        const payload = asEmbed
          ? {
              embeds: [
                new EmbedBuilder()
                  .setAuthor({
                    name:    client.t('embeds.broadcast.author', { user: interaction.user.username }),
                    iconURL: interaction.user.displayAvatarURL(),
                  })
                  .setDescription(message)
                  .setColor(parseColor(client.config.mainColor))
                  .setTimestamp(),
              ],
            }
          : { content: client.t('embeds.broadcast.plain', { message }) };

        await channel.send({ ...payload, allowedMentions: { parse: [], users: [], roles: [], repliedUser: false } });
        sent++;
      } catch {
        failed++;
      }
    }

    return interaction.editReply(
      failed > 0
        ? client.t('messages.broadcastResultFailed', { sent: String(sent), failed: String(failed) })
        : client.t('messages.broadcastResult', { sent: String(sent) })
    );
  },
};
