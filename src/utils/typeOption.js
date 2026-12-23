const { StringSelectMenuOptionBuilder } = require('discord.js');

// Minimal, consistent symbols keep ticket-type menus professional.
const TYPE_EMOJI = {
  consulta_general: '📩',
  reclamo: '⚠️',
  problemas_usuarios: '👤',
  soporte_tecnico: '🛠️',
  sugerencia: '💡',
  apelacion: '🔒',
  hablar_administracion: '📋',
  reclamar_recompensas: '💖',
  otro_motivo: '📌',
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
