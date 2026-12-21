const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  AttachmentBuilder,
} = require('discord.js');
const { typeOption } = require('./typeOption');
const path = require('path');
const { panelEmbed, panelAttributionEmbed } = require('./embeds');
const { ASSETS_DIR, resolvePanelAsset } = require('./assetResolver');

/**
 * Builds the full ticket-panel payload (embed + interaction row + file attachments).
 *
 * Shared by `/setup` (initial send) and the boot-time auto-refresh in `ready.js`,
 * so the panel always reflects the current config & locale — e.g. after an update
 * the operator no longer has to re-run `/setup` to pick up embed/text changes.
 *
 * @param {import('../client')} client
 * @returns {{ embeds: import('discord.js').EmbedBuilder[], attributionEmbed: import('discord.js').EmbedBuilder, components: ActionRowBuilder[], files: AttachmentBuilder[] }}
 */
function buildTicketPanel(client) {
  const embed = panelEmbed(client);
  const attribution = panelAttributionEmbed(client);
  const files = [];

  // ── Optional logo image ──────────────────────────────────────────────────
  const logoCfg = client.config.panel?.logo;
  if (logoCfg?.enabled && logoCfg?.file) {
    const logoPath = resolvePanelAsset(logoCfg.file);
    if (logoPath) {
      files.push(new AttachmentBuilder(logoPath, { name: logoCfg.file }));
      embed.setThumbnail(`attachment://${logoCfg.file}`);
    } else {
      client.logger.warn(`[Panel] Logo file not found: ${path.resolve(ASSETS_DIR, logoCfg.file)}`);
    }
  }

  // ── Optional banner image ────────────────────────────────────────────────
  const bannerCfg = client.config.panel?.banner;
  if (bannerCfg?.enabled && bannerCfg?.url) {
    embed.setImage(bannerCfg.url);
  } else if (bannerCfg?.enabled && bannerCfg?.file) {
    const bannerPath = resolvePanelAsset(bannerCfg.file);
    if (bannerPath) {
      files.push(new AttachmentBuilder(bannerPath, { name: bannerCfg.file }));
      embed.setImage(`attachment://${bannerCfg.file}`);
    } else {
      client.logger.warn(`[Panel] Banner file not found: ${path.resolve(ASSETS_DIR, bannerCfg.file)}`);
    }
  }

  // ── Interaction type ─────────────────────────────────────────────────────
  const types = client.config.ticketTypes.filter(t => t.enabled !== false);

  let row;

  // A dropdown is the primary panel interaction whenever there is more than
  // one ticket type. This keeps the choice visible and avoids an extra click.
  if (types.length > 1) {
    // Show the select menu directly in the panel — no button click needed.
    // The handler (tb_panelSelect) resets the menu after every use so Discord
    // never caches a previously selected value.
    const options = types.map(t => typeOption(t));

    row = new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('tb_panelSelect')
        .setPlaceholder(client.t('menus.ticketType'))
        .addOptions(options)
    );
  } else {
    // BUTTON mode (default): single green button opens ephemeral select or modal
    row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('tb_open')
        .setLabel(client.t('buttons.openTicket'))
        .setStyle(ButtonStyle.Success)
    );
  }

  return { embeds: [embed], attributionEmbed: attribution, components: [row], files };
}

module.exports = { buildTicketPanel, resolvePanelAsset };
