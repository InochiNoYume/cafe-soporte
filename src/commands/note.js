const { parseColor } = require('../utils/embeds');
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { getTicketByChannel, addNote, getNotes } = require('../database');
const { sendTicketEventLog } = require('../utils/ticketLogs');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('note')
    .setDescription('[STAFF/SUPERVISOR] Administra las notas internas del ticket.')
    .addSubcommand(sub =>
      sub.setName('add')
         .setDescription('Añade una nota interna.')
         .addStringOption(opt =>
           opt.setName('text').setDescription('Contenido de la nota interna.').setRequired(true).setMaxLength(1000)
         )
    )
    .addSubcommand(sub =>
      sub.setName('list')
         .setDescription('Muestra las notas internas del ticket.')
    ),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const ticket = await getTicketByChannel(interaction.channelId);
    if (!ticket) return interaction.editReply(client.t('messages.notATicket'));
    if (!(await client.isStaffIn(interaction.member, interaction.channelId, ticket))) {
      return interaction.editReply(client.t('messages.onlyStaff'));
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'add') {
      if (!canAddNote(ticket)) {
        return interaction.editReply(client.t('messages.ticketAlreadyClosed'));
      }
      await addNote(ticket.id, interaction.user.id, interaction.options.getString('text'));
      void sendTicketEventLog(client, interaction.channel, ticket, 'note_added', interaction.user.id, { Nota: 'Se añadió una nota interna (contenido privado).' });
      return interaction.editReply(client.t('messages.noteAdded'));
    }

    if (sub === 'list') {
      const notes = await getNotes(ticket.id); // chronological (oldest first)
      if (notes.length === 0) {
        return interaction.editReply(client.t('messages.notesEmpty'));
      }

      // Respect Discord embed limits: max 25 fields AND ~6000 total characters.
      // Pick the newest notes (walking backwards) until either limit is hit,
      // then restore chronological order for display.
      const MAX_FIELDS  = 25;
      const CHAR_BUDGET = 5500;
      const selected = [];
      let usedChars = 0;

      for (let i = notes.length - 1; i >= 0 && selected.length < MAX_FIELDS; i--) {
        const note = notes[i];
        const cost = 80 + (note.content?.length ?? 0);
        if (usedChars + cost > CHAR_BUDGET) break;
        usedChars += cost;
        selected.unshift(note);
      }

      const embed = new EmbedBuilder()
        .setAuthor({ name: 'CAFÉ SOPORTE  /  ARCHIVO INTERNO' })
        .setTitle(client.t('embeds.staffNotes.title', { count: String(ticket.id) }))
        .setDescription('Registro privado del equipo. Estas notas no son visibles para el solicitante.')
        .setColor(parseColor('#3B2216'))
        .setTimestamp();

      const authors = new Map();
      await Promise.all([...new Set(selected.map(note => note.author_id))].map(async authorId => {
        authors.set(authorId, await getNoteAuthorName(interaction.guild, client, authorId));
      }));

      for (const note of selected) {
        const createdAt = Math.floor(Number(note.created_at) / 1000);
        embed.addFields({
          name: `${authors.get(note.author_id) || 'Miembro no disponible'}  ·  <t:${createdAt}:R>`.slice(0, 256),
          value: String(note.content || '—').slice(0, 1024),
          inline: false,
        });
      }

      embed.setFooter({
        text: `Notas internas · ${selected.length} de ${notes.length} · Solo personal autorizado`,
      });

      return interaction.editReply({ embeds: [embed] });
    }
  },
};


async function getNoteAuthorName(guild, client, authorId) {
  let member = guild?.members?.cache?.get(authorId) ?? null;
  if (!member && guild?.members?.fetch) {
    member = await guild.members.fetch(authorId).catch(() => null);
  }
  if (member?.displayName) return member.displayName;

  let user = member?.user ?? null;
  if (!user && client?.users?.fetch) {
    user = await client.users.fetch(authorId).catch(() => null);
  }
  return user?.globalName || user?.username || 'Miembro no disponible';
}

module.exports.getNoteAuthorName = getNoteAuthorName;

function canAddNote(ticket) {
  return ticket?.status === 'open';
}

module.exports.canAddNote = canAddNote;
