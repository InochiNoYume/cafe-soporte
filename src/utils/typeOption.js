const { StringSelectMenuOptionBuilder } = require('discord.js');

// Ticket-type pictographs are generated from code points to keep source text policy-compliant.
const TYPE_EMOJI = {
  consulta_general: String.fromCodePoint(0x1F4E9),
  reclamo: String.fromCodePoint(0x26A0, 0xFE0F),
  problemas_usuarios: String.fromCodePoint(0x1F464),
  soporte_tecnico: String.fromCodePoint(0x1F6E0, 0xFE0F),
  sugerencia: String.fromCodePoint(0x1F4A1),
  apelacion: String.fromCodePoint(0x1F512),
  hablar_administracion: String.fromCodePoint(0x1F4CB),
  reclamar_recompensas: String.fromCodePoint(0x1F496),
  otro_motivo: String.fromCodePoint(0x1F4CC),
  // Legacy codes remain supported for already-open tickets and custom configs.
  support: String.fromCodePoint(0x2754),
  report: String.fromCodePoint(0x2755),
  request: String.fromCodePoint(0x2795),
};

/**
 * Select-menu option for a ticket type, shared by every type picker (panel,
 * open button, move). Discord rejects an empty option description, and the
 * dashboard creates new types with description '', so the description is
 * only set when the type has one. Before, such a type broke the whole menu.
 */
function typeOption(ticketType) {
  const option = new StringSelectMenuOptionBuilder()
    .setLabel(ticketType.name)
    .setValue(ticketType.codeName);

  const emoji = TYPE_EMOJI[ticketType.codeName] ?? String.fromCodePoint(0x2795);
  option.setEmoji(emoji);


  const description = ticketType.description?.trim().substring(0, 100);
  if (description) option.setDescription(description);

  return option;
}

module.exports = { typeOption };
