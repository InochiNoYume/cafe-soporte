/**
 * Command: /snippet
 * Send pre-defined canned responses into a ticket channel.
 * Subcommands: send <name> | list
 * Staff-only. Supports autocomplete.
 */
const { parseColor } = require('../utils/embeds');
const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { getTicketByChannel } = require('../database');
const { getAllSnippets, getSnippet, applyPlaceholders } = require('../utils/snippets');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('snippet')
    .setDescription('[STAFF/SUPERVISOR] Envía una respuesta predefinida.')
    .addSubcommand(sub =>
      sub
        .setName('send')
        .setDescription('[STAFF/SUPERVISOR] Envía una respuesta en este ticket.')
        .addStringOption(opt =>
          opt
            .setName('name')
            .setDescription('Nombre de la respuesta')
            .setRequired(true)
            .setAutocomplete(true)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('list')
        .setDescription('[STAFF/SUPERVISOR] Muestra las respuestas disponibles.')
    ),

  // ── Autocomplete ────────────────────────────────────────────────────────────
  async autocomplete(client, interaction) {
    const focused = interaction.options.getFocused().toLowerCase();
    let choices   = [];

    try {
      choices = getAllSnippets()
        .filter(s =>
          s.name.toLowerCase().includes(focused) ||
          (s.description ?? '').toLowerCase().includes(focused)
        )
        .slice(0, 25)
        .map(s => ({
          name:  `${s.name}${s.description ? ` — ${s.description}` : ''}`.slice(0, 100),
          value: s.name,
        }));
    } catch {
      // snippets.jsonc missing or invalid — return empty list silently
    }

    await interaction.respond(choices);
  },

  // ── Execute ─────────────────────────────────────────────────────────────────
  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { options, member } = interaction;

    // ── Staff check ────────────────────────────────────────────────────────────
    if (!(await client.isStaffIn(member, interaction.channelId))) {
      return interaction.editReply({
        content: client.t('messages.noPermission'),
      });
    }

    // ── Must be inside an open ticket ──────────────────────────────────────────
    const ticket = await getTicketByChannel(interaction.channelId);

    if (!ticket || ticket.status !== 'open') {
      return interaction.editReply({
        content: client.t('messages.snippet_not_in_ticket'),
      });
    }

    const sub = options.getSubcommand();

    // ── /snippet list ──────────────────────────────────────────────────────────
    if (sub === 'list') {
      let snippets;
      try {
        snippets = getAllSnippets();
      } catch (err) {
        return interaction.editReply({
          content: `◇ ${err.message}`,
        });
      }

      if (snippets.length === 0) {
        return interaction.editReply({
          content: client.t('messages.snippet_list_empty'),
        });
      }

      const embed = new EmbedBuilder()
        .setTitle(client.t('embeds.snippetList.title'))
        .setColor(parseColor(client.config.mainColor ?? '#B86B2B'))
        .setDescription(
          snippets
            .map(s =>
              `\`/snippet send ${s.name}\`\n> ${(s.description ?? s.content.slice(0, 60).replace(/\n/g, ' ')) + '…'}`
            )
            .join('\n\n')
        )
        .setFooter({
          text: client.t('embeds.snippetList.footer', { count: String(snippets.length) }),
        });

      return interaction.editReply({ embeds: [embed] });
    }

    // ── /snippet send <name> ───────────────────────────────────────────────────
    if (sub === 'send') {
      const name = options.getString('name', true);

      let snippet;
      try {
        snippet = getSnippet(name);
      } catch (err) {
        return interaction.editReply({
          content: `◇ ${err.message}`,
        });
      }

      if (!snippet) {
        return interaction.editReply({
          content: client.t('messages.snippet_not_found', { name }),
        });
      }

      // Resolve placeholders
      const typeConfig = client.config.ticketTypes?.find(
        tt => tt.codeName === ticket.type
      ) ?? {};

      const content = applyPlaceholders(snippet.content, {
        user:     `<@${ticket.creator_id}>`,
        staff:    `<@${member.id}>`,
        type:     typeConfig.name ?? ticket.type ?? '',
        priority: ticket.priority ?? '',
      });

      // Build message payload
      const payload = {};

      if (snippet.embed) {
        const embed = new EmbedBuilder()
          .setDescription(content)
          .setColor(parseColor(snippet.embed.color ?? client.config.mainColor ?? '#B86B2B'));
        if (snippet.embed.title) embed.setTitle(snippet.embed.title);
        payload.embeds = [embed];
      } else {
        payload.content = content;
      }

      // The interaction was deferred before database/config reads above.
      const channel = interaction.channel
        ?? await client.channels.fetch(interaction.channelId).catch(() => null);
      if (!channel) return interaction.editReply(client.t('messages.channelNotFound'));
      await channel.send({ ...payload, allowedMentions: { parse: [], users: [], roles: [], repliedUser: false } });

      return interaction.editReply({
        content: client.t('messages.snippet_sent', { name: snippet.name }),
      });
    }
  },
};
