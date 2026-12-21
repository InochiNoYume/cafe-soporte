const { StringSelectMenuOptionBuilder } = require('discord.js');

// Visual accents are intentionally limited to ticket-type dropdown options.
const TYPE_EMOJI = {
  support: String.fromCodePoint(0x1F3A7),
  report: String.fromCodePoint(0x1F6A8),
  request: String.fromCodePoint(0x1F4A1),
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

  const emoji = TYPE_EMOJI[ticketType.codeName] ?? String.fromCodePoint(0x1F4C1);
  option.setEmoji(emoji);


  const description = ticketType.description?.trim().substring(0, 100);
  if (description) option.setDescription(description);

  return option;
}

module.exports = { typeOption };
