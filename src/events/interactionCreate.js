const { MessageFlags } = require('discord.js');

module.exports = {
  name: 'interactionCreate',

  async execute(client, interaction) {
    try {
      // ── Unfinished configuration ────────────────────────────────────────────
      // The bot starts with safe defaults and environment overrides. Until required
      // Discord IDs are configured, ticket interactions stay closed.
      //
      // The gate sits here, on the one dispatcher every command, button, menu and
      // modal passes through, and not in the handful of files that open tickets.
      // A per-handler check is a list that the next handler quietly falls off.
      if (client.configPending?.length > 0) {
        if (interaction.isAutocomplete()) {
          await interaction.respond([]).catch(() => null);
          return;
        }
        await interaction.reply({
          content: client.t('messages.configError'),
          flags: MessageFlags.Ephemeral,
        }).catch(() => null);
        client.logger.warn(
          `[Interactions] Refused "${interaction.customId ?? interaction.commandName}" — ` +
          `${client.configPending.length} configuration issue(s) still need attention:`,
        );
        // Repeat the exact field descriptions beside the refused interaction so
        // operators do not have to scroll back through the startup console.
        client.configPending.forEach((issue, index) => {
          client.logger.warn(`  ${index + 1}. ${issue}`);
        });
        client.logger.warn('[Interactions] Corrige las variables de entorno correspondientes y reinicia el bot.');
        return;
      }

      // ── Slash commands ──────────────────────────────────────────────────────
      if (interaction.isChatInputCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) {
          await interaction.reply({
            content: 'Este comando no está disponible en esta versión del bot.',
            flags: MessageFlags.Ephemeral,
          }).catch(() => null);
          return;
        }
        await command.execute(client, interaction);
        return;
      }

      // ── Context menu commands (right-click → Apps) ──────────────────────────
      // Same registry as slash commands: names cannot collide, so one lookup works.
      if (interaction.isContextMenuCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) {
          await interaction.reply({
            content: 'Este comando no está disponible en esta versión del bot.',
            flags: MessageFlags.Ephemeral,
          }).catch(() => null);
          return;
        }
        await command.execute(client, interaction);
        return;
      }

      // ── Autocomplete ────────────────────────────────────────────────────────
      if (interaction.isAutocomplete()) {
        const command = client.commands.get(interaction.commandName);
        if (!command?.autocomplete) {
          await interaction.respond([]).catch(() => null);
          return;
        }
        await command.autocomplete(client, interaction);
        return;
      }

      // ── Buttons, Select Menus, Modals ───────────────────────────────────────
      if (
        interaction.isButton() ||
        interaction.isStringSelectMenu() ||
        interaction.isUserSelectMenu() ||
        interaction.isModalSubmit()
      ) {
        const customId = interaction.customId;

        if (client.components.has(customId)) {
          await client.components.get(customId).execute(client, interaction);
          return;
        }

        const prefix = customId.split(':')[0];
        if (client.components.has(prefix)) {
          await client.components.get(prefix).execute(client, interaction);
          return;
        }

        client.logger.warn(`[Interactions] No handler for customId: ${customId}`);
        await interaction.reply({
          content: 'Esta acción ya no está disponible. Actualiza el mensaje e inténtalo de nuevo.',
          flags: MessageFlags.Ephemeral,
        }).catch(() => null);
      }
    } catch (err) {
      client.logger.error('[Interactions] Unhandled error:', err);

      const reply = { content: client.t('messages.internalError'), flags: MessageFlags.Ephemeral };
      // A deferred interaction still has an unedited original response. Edit it
      // instead of sending a follow-up, otherwise Discord can leave the original
      // "thinking" response visible indefinitely after a handler throws.
      if (interaction.deferred && !interaction.replied) {
        await interaction.editReply(reply).catch(() => null);
      } else if (interaction.replied) {
        await interaction.followUp(reply).catch(() => null);
      } else {
        await interaction.reply(reply).catch(() => null);
      }
    }
  },
};
