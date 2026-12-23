/**
 * Shared ticket lifecycle logic — used by commands AND button handlers.
 */

const {
  PermissionFlagsBits,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  EmbedBuilder,
  AttachmentBuilder,
  OverwriteType,
} = require('discord.js');
const path = require('path');
const { randomUUID } = require('crypto');
const { ASSETS_DIR, resolvePanelAsset } = require('./assetResolver');
const db = require('../database');
const { sendTicketEventLog } = require('./ticketLogs');
const { generateTranscript, fetchAllMessages } = require('./transcript');
const { uploadTranscript, isMskConfigured } = require('./mskApi');
const {
  ticketOpenedEmbed,
  ticketClosedEmbed,
  ticketClosedDMEmbed,
  ticketReopenedEmbed,
  ticketLogEmbed,
  ratingRequestEmbed,
  parseColor,
} = require('./embeds');

const PRIORITY_SYMBOL = { low: '▽', medium: '◇', high: '◆', urgent: '!' };
const PRIORITY_LABEL = { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', urgent: 'Dringend' };
const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);
const PRIORITY_EMOJI = { low: '🟢', medium: '🟡', high: '🟠', urgent: '🔴' };

function priorityEmoji(priority) {
  return PRIORITY_EMOJI[priority] ?? PRIORITY_EMOJI.medium;
}

function withPriorityChannelName(name, priority) {
  const base = String(name ?? 'ticket').replace(/^(?:🟢|🟡|🟠|🔴|🟤)-?/u, '').replace(/^-+/, '');
  return `${priorityEmoji(priority)}-${base || 'ticket'}`.slice(0, 100);
}

function buildClosedChannelName(name, priority) {
  const base = String(name ?? 'ticket').replace(/^(?:closed-)+/iu, '');
  return `closed-${withPriorityChannelName(base, priority)}`.slice(0, 100);
}

function buildReopenedChannelName(name, priority) {
  const base = String(name ?? 'ticket').replace(/^(?:closed-)+/iu, '');
  return withPriorityChannelName(base, priority);
}


function replaceTicketTypeInChannelName(name, oldType, newType, ticketTypes, priority) {
  const oldSlug = sanitizeName(oldType?.codeName || oldType?.name || '');
  const newSlug = sanitizeName(newType?.codeName || newType?.name || '');
  const knownSlugs = new Set((ticketTypes ?? []).map(type => sanitizeName(type.codeName || type.name)));
  const parts = String(name ?? 'ticket').split('-');
  const firstTypeIndex = parts.findIndex(part => knownSlugs.has(part));
  let renamed = String(name ?? 'ticket');
  if (firstTypeIndex >= 0) {
    const withoutTypeSlugs = parts.filter(part => !knownSlugs.has(part));
    withoutTypeSlugs.splice(Math.min(firstTypeIndex, withoutTypeSlugs.length), 0, newSlug);
    renamed = withoutTypeSlugs.join('-');
  } else if (oldSlug && renamed.includes(oldSlug)) {
    renamed = renamed.replace(oldSlug, newSlug);
  }
  return withPriorityChannelName(renamed, priority);
}

function buildTicketMessageComponents(client, ticket, actionRow) {
  const rows = [actionRow];
  if (client.config.userNotifications?.enabled) {
    const { buildNotifyButton } = require('../components/buttons/notifyToggle');
    rows.push(new ActionRowBuilder().addComponents(buildNotifyButton(Boolean(ticket?.notify_on_reply), client)));
  }
  return rows;
}

// Restrained, functional symbols are used only in dropdown options.
const ACTION_EMOJI = {
  claim: [0x2795], unclaim: [0x2796], transfer: [0x1F500], move: [0x1F500],
  lock: [0x1F512], unlock: [0x1F513],
  'priority:low': [0x1F7E2], 'priority:medium': [0x1F7E1],
  'priority:high': [0x1F7E0], 'priority:urgent': [0x1F534],
  note: [0x1F4DD], 'participant:add': [0x2795], 'participant:remove': [0x2796],
  close: [0x1F6AA], reopen: [0x1F501], delete: [0x1F5D1, 0xFE0F],
};

function menuEmoji(value) {
  const codePoints = ACTION_EMOJI[value];
  return codePoints ? { name: String.fromCodePoint(...codePoints) } : undefined;
}

/** Send a concise, public audit notice inside the ticket after a successful action. */
async function sendTicketActionNotice(client, channel, title, description, color = null) {
  if (!channel?.send) return null;
  const embed = new EmbedBuilder()
    .setColor(color ?? parseColor(client?.config?.mainColor ?? '#B86B2B'))
    .setAuthor({ name: 'CAFÉ SOPORTE  /  ACTIVIDAD DEL TICKET' })
    .setTitle(String(title).slice(0, 256))
    .setDescription(String(description).slice(0, 4096))
    .setFooter({ text: 'Cafetería Humilde · Registro de actividad' })
    .setTimestamp();
  try {
    return await channel.send({ embeds: [embed], allowedMentions: { parse: [], users: [], roles: [] } });
  } catch (error) {
    client?.logger?.warn?.(`[TicketNotice] Could not publish action notice in ${channel.id}: ${error.message}`);
    return null;
  }
}

// Hardcoded English label used before the claim field was localized. Still
// matched when refreshing, so opening messages posted by older versions get
// their field replaced instead of duplicated.
const LEGACY_CLAIM_SYMBOL = String.fromCodePoint(0x1F64B);
const LEGACY_CLAIM_FIELD = `${LEGACY_CLAIM_SYMBOL} Claimed by`;

function claimedByLabel(client) {
  return client?.locale?.embeds?.ticketLog?.fields?.claimed ?? 'Claimed by';
}

/**
 * Normalize legacy/current assignee metadata into exactly one RESPONSABLE field.
 * Older summaries used Encargado (and some locales used Claimed by); keeping
 * both labels caused the same staff member to appear twice after a claim.
 */
function buildTicketSummaryFields(existingFields, claimedBy, client, ticket = null, channel = null) {
  const claimField = `◇ ${claimedByLabel(client)}`;
  const legacyLocalizedClaim = `${LEGACY_CLAIM_SYMBOL} ${claimedByLabel(client)}`;
  const replaceable = new Set([
    'responsable', 'encargado', 'assignee', 'tipo', 'type',
    'prioridad', 'priority', 'estado', 'status', 'bloqueo',
    'lock', 'acceso', 'participantes',
  ]);
  const fields = (existingFields ?? []).filter(field =>
    !replaceable.has(normalizeFieldName(field)) &&
    field.name !== claimField &&
    field.name !== LEGACY_CLAIM_FIELD &&
    field.name !== legacyLocalizedClaim
  );
  fields.push({
    name: 'RESPONSABLE',
    value: claimedBy ? `<@${claimedBy}>` : 'Sin asignar',
    inline: true,
  });
  if (ticket?.status === 'open') {
    fields.push({ name: 'ESTADO', value: 'ABIERTO', inline: true });
  }

  if (ticket?.type) {
    const type = client.config.ticketTypes?.find(item => item.codeName === ticket.type);
    fields.push({ name: 'TIPO', value: String(type?.name ?? ticket.type).slice(0, 1024), inline: true });
  }
  if (ticket?.priority) {
    fields.push({ name: 'PRIORIDAD', value: `${priorityEmoji(ticket.priority)} ${String(client.t(`priorities.${ticket.priority}`) ?? ticket.priority)}`.slice(0, 1024), inline: true });
  }
  if (ticket && Object.prototype.hasOwnProperty.call(ticket, 'locked')) {
    fields.push({ name: 'BLOQUEO', value: ticket.locked ? 'Bloqueado' : 'Desbloqueado', inline: true });
  }

  if (channel && ticket && channel.permissionOverwrites?.cache) {
    const participantIds = [...channel.permissionOverwrites.cache.values()]
      .filter(overwrite =>
        overwrite.type === OverwriteType.Member &&
        overwrite.id !== client.user.id &&
        overwrite.id !== ticket.creator_id &&
        overwrite.id !== claimedBy &&
        overwrite.allow?.has?.(PermissionFlagsBits.ViewChannel)
      )
      .map(overwrite => overwrite.id)
      .filter(id => {
        const member = channel.guild.members.cache.get(id);
        return member &&
          !client.isStaff(member, client.ticketTypeOf(ticket)) &&
          !client.isSupervisor?.(member) &&
          !client.isAdminUser?.(member);
      });
    fields.push({
      name: 'PARTICIPANTES',
      value: participantIds.length ? participantIds.map(id => `<@${id}>`).join(', ').slice(0, 1024) : 'Ninguno',
      inline: false,
    });
  }
  return fields;
}

function normalizeFieldName(field) {
  return String(field?.name ?? '').trim().toLocaleLowerCase();
}

function buildClosedTicketFields(existingFields, ticket, closer, reason, client) {
  const metadata = new Set([
    'estado', 'status', 'motivo de cierre', 'cerrado por',
    'responsable', 'encargado', 'assignee', 'tipo', 'type',
    'prioridad', 'priority', 'bloqueo', 'acceso', 'participantes',
  ]);
  const fields = (existingFields ?? []).filter(field => !metadata.has(normalizeFieldName(field)));
  const ticketTypeName = client.config.ticketTypes?.find(type => type.codeName === ticket.type)?.name || ticket.type;
  fields.push(
    { name: 'RESPONSABLE', value: ticket.claimed_by ? `<@${ticket.claimed_by}>` : 'Sin asignar', inline: true },
    { name: 'TIPO', value: String(ticketTypeName).slice(0, 1024), inline: true },
  );
  const priority = ticket.priority;
  if (priority) {
    fields.push({
      name: 'PRIORIDAD',
      value: `${priorityEmoji(priority)} ${String(client.t(`priorities.${priority}`) ?? priority)}`.slice(0, 1024),
      inline: true,
    });
  }
  fields.push(
    { name: 'ESTADO', value: 'CERRADO', inline: true },
    { name: 'CERRADO POR', value: `<@${closer.id}>`, inline: true },
    { name: 'MOTIVO DE CIERRE', value: String(reason || client.t('messages.noReasonGiven')).slice(0, 1024), inline: false },
  );
  return fields;
}

/** Locate the persistent ticket summary message, including messages from older versions. */
async function findTicketMainMessage(channel, client) {
  const isMainMessage = message => {
    if (message.author.id !== client.user.id || message.embeds.length === 0) return false;
    const fields = message.embeds[0].fields ?? [];
    const fieldNames = new Set(fields.map(field => normalizeFieldName(field)));
    const hasRequesterField = fieldNames.has('usuario') || fieldNames.has('solicitante');
    const hasAssigneeAndType = (fieldNames.has('responsable') || fieldNames.has('encargado')) &&
      (fieldNames.has('tipo') || fieldNames.has('type'));
    const hasSummaryFields = hasRequesterField || hasAssigneeAndType;
    const hasTicketControls = message.components.some(row =>
      row.components.some(component =>
        ['tb_ticketActions', 'tb_close', 'tb_claim', 'tb_unclaim'].includes(component.customId)
      )
    );
    return hasSummaryFields || hasTicketControls;
  };

  try {
    // Fast path: the main summary is normally among the latest messages.
    // Check the in-memory cache first, then fetch only the newest page.
    const cached = channel.messages.cache?.find(isMainMessage);
    if (cached) return cached;

    const latest = await channel.messages.fetch({ limit: 100 });
    const recent = latest.find(isMainMessage);
    if (recent) return recent;
    if (latest.size < 100) return null;

    // Preserve compatibility with older tickets where the summary may be
    // buried deeper in the history.
    let before = latest.last()?.id;
    const visitedCursors = new Set(before ? [before] : []);
    const maxPages = 12;
    for (let page = 1; page < maxPages; page++) {
      if (!before) return null;
      const messages = await channel.messages.fetch({ limit: 100, before });
      if (!messages?.size) return null;
      const found = messages.find(isMainMessage);
      if (found) return found;
      if (messages.size < 100) return null;
      const nextCursor = messages.last()?.id;
      if (!nextCursor || visitedCursors.has(nextCursor)) {
        client.logger?.warn?.('[TicketMessage] Pagination stopped: Discord repeated a history cursor.');
        return null;
      }
      visitedCursors.add(nextCursor);
      before = nextCursor;
    }
    client.logger?.warn?.('[TicketMessage] Main summary not found within the 1,100-message search limit.');
    return null;
  } catch (error) {
    client.logger?.warn?.(`[TicketMessage] Could not locate the main ticket message: ${error.message}`);
    return null;
  }
}

async function findTicketAuxiliaryMessages(channel, client, mainMessageId) {
  const result = [];
  let before;
  const visitedCursors = new Set();
  try {
    for (let page = 0; page < 12; page++) {
      const options = { limit: 100 };
      if (before) options.before = before;
      const messages = await channel.messages.fetch(options);
      if (!messages?.size) break;
      let reachedMainMessage = false;

      // Ticket controls are posted after the persistent summary. Once that
      // message is reached, older conversation history cannot contain newer
      // auxiliary controls, so stop instead of scanning the whole transcript.
      for (const message of messages.values()) {
        if (mainMessageId && message.id === mainMessageId) {
          reachedMainMessage = true;
          break;
        }
        if (message.author.id === client.user.id && message.components.length > 0) {
          result.push(message);
        }
      }

      if (reachedMainMessage || messages.size < 100) break;
      const nextCursor = messages.last()?.id;
      if (!nextCursor || visitedCursors.has(nextCursor)) {
        client.logger?.warn?.('[TicketMessage] Auxiliary-message scan stopped: repeated history cursor.');
        break;
      }
      visitedCursors.add(nextCursor);
      before = nextCursor;
    }
  } catch (error) {
    client.logger?.warn?.(`[TicketMessage] Could not scan auxiliary controls: ${error.message}`);
  }
  return result;
}

// ─── Channel Topic ────────────────────────────────────────────────────────────

async function updateChannelTopic(channel, ticket, overrides = {}, client) {
  // Match upstream MSK: the caller supplies the committed ticket state.
  // A presentation-only topic update must never perform another SQLite read.
  const priority = overrides.priority ?? ticket.priority ?? 'medium';
  const claimedBy = overrides.claimedBy !== undefined
    ? overrides.claimedBy
    : ticket.claimed_by;

  const priorityLabel = client?.t(`priorities.${priority}`)
    ?? `${PRIORITY_SYMBOL[priority]} ${PRIORITY_LABEL[priority]}`;

  let topic = priorityLabel;
  if (claimedBy) topic += ` | ◇ ${claimedByLabel(client)} <@${claimedBy}>`;

  await channel.setTopic(topic).catch(err =>
    client?.logger?.warn?.(`[Topic] Could not set topic: ${err.message}`)
  );
}

/**
 * Build a banner embed. The open banner is attached to the main ticket message
 * so Discord renders its image above the action menu; closed banners stay separate.
 */
function buildTicketBanner(client, state) {
  const marker = 'Café Soporte • Banner ticket:';
  const config = client.config.ticketBanners?.[state];
  if (!config?.enabled || (!config.url && !config.file)) return null;

  const imagePath = config.url ? null : resolvePanelAsset(config.file, ASSETS_DIR);
  if (!config.url && !imagePath) {
    client.logger.warn(`[TicketBanner] ${state} banner not found: ${path.resolve(ASSETS_DIR, config.file)}`);
    return null;
  }

  const stateLabel = state === 'closed' ? 'Ticket Cerrado' : 'Ticket Abierto';
  const embed = new EmbedBuilder()
    .setColor(parseColor(client.config.mainColor ?? '#B86B2B'))
    .setImage(config.url || `attachment://${path.basename(config.file)}`)
    .setFooter({ text: `${marker} ${stateLabel}` });
  const files = imagePath
    ? [new AttachmentBuilder(imagePath, { name: path.basename(config.file) })]
    : [];
  return { embed, files };
}

/** Keep legacy/closed-state banners as a separate message where no action row is attached. */
/**
 * Remove legacy standalone ticket banners. Current open/closed banners are
 * embeds on the persistent summary message; old versions posted them separately.
 */
async function removeStandaloneTicketBanners(channel, client) {
  const marker = 'Café Soporte • Banner ticket:';
  let before;
  let removed = 0;
  try {
    for (let page = 0; page < 10; page++) {
      const options = { limit: 100 };
      if (before) options.before = before;
      const messages = await channel.messages.fetch(options);
      if (!messages.size) break;
      const candidates = messages.filter(message =>
        message.author.id === client.user.id &&
        message.embeds.some(embed => embed.footer?.text?.startsWith(marker)) &&
        !message.components.some(row => row.components.some(component => component.customId === 'tb_ticketActions'))
      );
      await Promise.all(candidates.map(message => message.delete().then(() => { removed++; }).catch(error => {
        client.logger.warn(`[TicketBanner] Could not remove legacy banner ${message.id}: ${error.message}`);
      })));
      if (messages.size < 100) break;
      before = messages.last().id;
    }
  } catch (error) {
    client.logger.warn(`[TicketBanner] Could not scan legacy standalone banners: ${error.message}`);
  }
  return removed;
}

// ─── Opening Message Refresh ──────────────────────────────────────────────────

async function refreshTicketMessage(channel, isClaimed, ticket, overrides = {}, client, knownOpeningMessage = null) {
  try {
    // The opening embed is immutable after creation. Only the action menu is
    // refreshed for state transitions that change its available options.
    // Use the caller's freshly-read/committed ticket row: no extra SQLite query
    // and no history scan when the interaction already supplied its message.
    const openingMsg = knownOpeningMessage ?? await findTicketMainMessage(channel, client);
    if (!openingMsg) {
      client?.logger?.warn?.('[refreshTicketMessage] Opening message not found.');
      return;
    }

    const displayTicket = { ...ticket, ...overrides };
    const claimedBy = displayTicket.claimed_by ?? null;
    const currentlyClaimed = Boolean(claimedBy);
    const newButtons = buildTicketButtons(client, currentlyClaimed, displayTicket);
    await openingMsg.edit({
      components: buildTicketMessageComponents(client, displayTicket, newButtons),
    });
  } catch (err) {
    client?.logger?.warn?.(`[refreshTicketMessage] ${err.message}`);
  }
}

// ─── Ticket Button Row ────────────────────────────────────────────────────────

function buildTicketButtons(client, isClaimed = false, ticket = null) {
  const options = [];
  const add = (label, value, description) => {
    options.push({ label, value, description, emoji: menuEmoji(value) });
  };

  if (client.config.claimOption?.claimButton !== false) {
    if (isClaimed) {
      add('Liberar ticket', 'unclaim', 'Devolver el ticket al equipo para que vuelva a estar disponible.');
      add('Transferir encargado', 'transfer', 'Asignar la atención a otro miembro autorizado.');
    } else {
      add('Reclamar ticket', 'claim', 'Asignarte como responsable de este ticket.');
    }
  }

  const enabledTypes = (client.config.ticketTypes ?? []).filter(type => type.enabled !== false);
  if (enabledTypes.length > 1) {
    add('Cambiar tipo de ticket', 'move', 'Cambiar el tipo y el nombre del canal; permanece en la categoría común.');
  }

  if (ticket?.locked) {
    add('Desbloquear conversación', 'unlock', 'Permitir que el creador y participantes vuelvan a escribir.');
  } else {
    add('Bloquear conversación', 'lock', 'Impedir que el creador y participantes envíen mensajes.');
  }

  add('Prioridad: baja', 'priority:low', 'Marcar el ticket con prioridad baja.');
  add('Prioridad: media', 'priority:medium', 'Marcar el ticket con prioridad media.');
  add('Prioridad: alta', 'priority:high', 'Marcar el ticket con prioridad alta.');
  add('Prioridad: urgente', 'priority:urgent', 'Marcar el ticket como urgente.');
  add('Añadir nota interna', 'note', 'Guardar una nota privada para el equipo.');
  add('Añadir participante', 'participant:add', 'Dar acceso a otra persona al ticket.');
  add('Quitar participante', 'participant:remove', 'Retirar el acceso de una persona al ticket.');

  if (client.config.closeOption?.closeButton !== false) {
    add('Cerrar ticket', 'close', 'Finalizar la atención de este ticket.');
  }

  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('tb_ticketActions')
      .setPlaceholder('Acciones del ticket')
      .addOptions(options.slice(0, 25))
  );
}

// ─── Closed Button Row ──────────────────────────────────────────────────────────

/**
 * Build the action row shown beneath the "ticket closed" embed:
 * an optional reopen button (gated on reopenOption) followed by the delete button.
 * Shared between performClose and the auto-close loop so both closing paths
 * offer the same delete/reopen controls.
 */
function buildClosedButtons(client) {
  const options = [];
  const reopenCfg = client.config.reopenOption ?? {};

  if (reopenCfg.enabled && reopenCfg.button !== false) {
    options.push({
      label: 'Reabrir ticket',
      value: 'reopen',
      description: 'Volver a abrir este ticket.',
      emoji: menuEmoji('reopen'),
    });
  }

  options.push({
    label: 'Eliminar ticket',
    value: 'delete',
    description: 'Eliminar el canal después de confirmar.',
    emoji: menuEmoji('delete'),
  });

  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('tb_ticketActions')
      .setPlaceholder('Acciones del ticket cerrado')
      .addOptions(options)
  );
}

// ─── Open ─────────────────────────────────────────────────────────────────────

/** True when `member` holds at least one of the role ids in `ids`. */
function hasAnyRole(member, ids) {
  return (ids ?? []).some(roleId => member.roles.cache.has(roleId));
}

/**
 * The per-type part of getOpenRefusal: `cantAccess` (block list) first, then
 * `requiredRoles` (allow list, empty = everyone). No bypass for staff or
 * admins. Synchronous, so the panel button can use it to filter the type list.
 *
 * @returns {{key: string}|null}
 */
function getTypeAccessRefusal(member, ticketType) {
  if (hasAnyRole(member, ticketType.cantAccess)) return { key: 'messages.noAccessToType' };

  const required = ticketType.requiredRoles ?? [];
  if (required.length > 0 && !hasAnyRole(member, required)) return { key: 'messages.requiredRoleMissing' };

  return null;
}

/**
 * Why `member` may not open a ticket (of `ticketType`, when given), or null if
 * they may. The single source of truth for every open path: the panel button,
 * both select menus, the questions modal and openTicket() itself.
 *
 * @param {object} client
 * @param {import('discord.js').GuildMember} member
 * @param {object|null} ticketType  null = "any type" (before a type is picked)
 * @returns {Promise<{key: string, vars?: object}|null>} locale key + variables
 */
async function getOpenRefusal(client, member, ticketType = null) {
  const cfg = client.config;
  const guildId = member.guild.id;

  // The one-open-ticket rule applies to every account, including BOT_OWNER_ID.
  // Check it first so privileged testing access cannot create duplicate active tickets.
  const open = await db.getOpenTicketsByUser(member.id, guildId);
  if (open.length >= 1) {
    return { key: 'messages.ticketLimitReached', vars: { limit: '1' } };
  }

  // The configured owner bypasses the remaining eligibility restrictions.
  if (client.isOwner?.(member)) return null;

  if (await db.isBlacklisted(member.id, guildId)) return { key: 'messages.blacklisted' };
  if (hasAnyRole(member, cfg.rolesWhoCanNotCreateTickets)) return { key: 'messages.cannotCreateTickets' };

  if (ticketType) {
    const typeRefusal = getTypeAccessRefusal(member, ticketType);
    if (typeRefusal) return typeRefusal;
  }

  return null;
}

/** Locale text for a refusal from getOpenRefusal / openTicket. */
function refusalText(client, refusal) {
  return client.t(refusal.key, refusal.vars ?? {});
}

// Users whose ticket is being created right now. The limit check and the DB
// insert are separated by the channel creation, so without this a burst of
// select-menu picks or modal submits would each pass the check.
const openingUsers = new Set();

function openingKey(guildId, userId) {
  return `${guildId}:${userId}`;
}

/**
 * Open a ticket: checks eligibility, creates the channel and the DB row.
 *
 * @returns {Promise<{channel: import('discord.js').TextChannel|null, refusal: {key: string, vars?: object}|null}>}
 *          `refusal` is set when the user may not open the ticket; both null
 *          means creation failed.
 */
async function openTicket(client, guild, user, ticketType, answers = []) {
  if (!ticketType || ticketType.enabled === false) {
    return { channel: null, refusal: { key: 'messages.unknownTicketType' } };
  }

  const lockKey = openingKey(guild.id, user.id);
  if (openingUsers.has(lockKey)) {
    return { channel: null, refusal: { key: 'messages.ticketOpenInProgress' } };
  }

  openingUsers.add(lockKey);
  try {
    const member = guild.members.cache?.get(user.id)
      ?? await guild.members.fetch(user.id).catch(() => null);
    if (!member) return { channel: null, refusal: null };

    const refusal = await getOpenRefusal(client, member, ticketType);
    if (refusal) return { channel: null, refusal };

    const channel = await createTicketChannel(client, guild, user, ticketType, answers);
    return { channel, refusal: null };
  } finally {
    openingUsers.delete(lockKey);
  }
}

async function createTicketChannel(client, guild, user, ticketType, answers) {
  const cfg = client.config;

  const totalCount   = await db.getTotalTicketCount(guild.id);
  const ticketNumber = totalCount + 1;

  const nameTpl     = ticketType.ticketNameOption || cfg.ticketNameOption || 'ticket-TICKETTYPE-USERNAME';
  const initialPriority = VALID_PRIORITIES.has(ticketType.priority) ? ticketType.priority : 'medium';
  const channelName = withPriorityChannelName(nameTpl
    .replace(/TICKETTYPE/g,  sanitizeName(ticketType.codeName || ticketType.name))
    .replace(/USERNAME/g,    sanitizeName(user.username))
    .replace(/USERID/g,      user.id)
    .replace(/TICKETCOUNT/g, String(ticketNumber))
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 100) || 'ticket', initialPriority);

  const overwrites = [
    { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
    // The bot itself: the @everyone deny above applies to it too, so without
    // Administrator it would lock itself out of the channel it just created.
    {
      id:    client.user.id,
      type:  OverwriteType.Member,
      allow: [
        PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    },
    {
      id:    user.id,
      allow: [
        PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
      ],
    },
  ];

  // Resolve privileged members in parallel, using the guild cache first.
  // Serial REST member fetches made ticket creation latency grow linearly with
  // the number of configured administrators.
  const ownerId = client.ownerUserId && client.ownerUserId !== user.id ? client.ownerUserId : null;
  const adminIds = [...new Set(client.adminUserIds ?? [])]
    .filter(id => id !== user.id && id !== ownerId);
  const [ownerMember, adminMembers] = await Promise.all([
    ownerId
      ? Promise.resolve(guild.members.cache?.get(ownerId) ?? guild.members.fetch(ownerId).catch(() => null))
      : Promise.resolve(null),
    Promise.all(adminIds.map(id =>
      Promise.resolve(guild.members.cache?.get(id) ?? guild.members.fetch(id).catch(() => null))
    )),
  ]);

  // The configured owner receives a direct member overwrite if present in this guild.
  if (ownerMember) {
    overwrites.push({
      id: ownerId,
      type: OverwriteType.Member,
      allow: [
        PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks,
      ],
    });
  }

  // Configured ADMIN users keep access even without a Discord staff role.
  for (const adminMember of adminMembers) {
    if (adminMember) {
      overwrites.push({ id: adminMember.id, type: OverwriteType.Member, allow: [
        PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks,
      ] });
    }
  }

  const staffRoles = (ticketType.staffRoles?.length > 0)
    ? ticketType.staffRoles
    : (cfg.rolesWhoHaveAccessToTheTickets ?? []);

  /**
   * Only pass roles that actually exist in this guild.
   *
   * discord.js rejects the WHOLE channel creation with
   * "Supplied parameter is not a cached User or Role" if a single overwrite id
   * is unknown. A role that was deleted in Discord after the config was written
   * would therefore break EVERY ticket — so drop the unknown ones, warn loudly,
   * and still create the ticket.
   */
  const existingRoles = (ids, field) => {
    const kept = [];
    for (const roleId of ids ?? []) {
      if (guild.roles.cache.has(roleId)) kept.push(roleId);
      else {
        client.logger.warn(
          `[openTicket] ${field}: role "${roleId}" does not exist in this guild — skipping it. ` +
          'Configura el ID del rol en STAFF_ROLE_IDS o TICKET_TYPE_<TIPO>_STAFF_ROLE_IDS; de lo contrario, el equipo no verá este ticket.',
        );
      }
    }
    return kept;
  };

  // Staff can inspect an unclaimed ticket, but only the creator can write
  // until a staff member claims it.
  for (const roleId of existingRoles(staffRoles, 'staffRoles').filter(id => !client.supervisorRoleIds?.has(id))) {
    overwrites.push({
      id: roleId,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
      deny: [
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.CreatePublicThreads,
        PermissionFlagsBits.CreatePrivateThreads,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ManageMessages,
      ],
    });
  }

  // Supervisors retain visibility and can intervene in every ticket type,
  // including tickets already claimed by a staff member.
  for (const roleId of existingRoles([...(client.supervisorRoleIds ?? [])], 'SUPERVISOR_ROLE_IDS')) {
    overwrites.push({
      id: roleId,
      allow: [
        PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads,
        PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks,
      ],
    });
  }

  for (const roleId of existingRoles(ticketType.cantAccess, 'cantAccess').filter(id => !client.supervisorRoleIds?.has(id))) {
    overwrites.push({ id: roleId, deny: [PermissionFlagsBits.ViewChannel] });
  }

  let channel;
  try {
    channel = await guild.channels.create({
      name:                 channelName,
      type:                 ChannelType.GuildText,
      parent:               cfg.ticketCategoryId || null,
      permissionOverwrites: overwrites,
    });
  } catch (err) {
    client.logger.error('[openTicket] Failed to create channel:', err);
    return null;
  }

  // Predefined priority per ticket type (falls back to 'medium' on missing/invalid value)
  const priority = VALID_PRIORITIES.has(ticketType.priority) ? ticketType.priority : 'medium';

  // Persist the ticket before publishing its controls. If the database write
  // fails, remove the channel we just created so it cannot become an untracked
  // ticket that staff cannot manage through the bot.
  let ticket;
  try {
    await db.createTicket({ channelId: channel.id, guildId: guild.id, creatorId: user.id, type: ticketType.codeName, priority });
    ticket = await db.getTicketByChannel(channel.id);
    if (!ticket) throw new Error('La base de datos no devolvió el ticket recién creado.');
  } catch (error) {
    client.logger.error('[openTicket] Could not persist the new ticket:', error);
    await channel.delete('Limpieza: no se pudo guardar el ticket en la base de datos.')
      .catch(cleanupError => client.logger.error(
        `[openTicket] Could not remove orphan channel ${channel.id}: ${cleanupError.message}`
      ));
    return null;
  }

  // Match MSK: topic metadata is best-effort presentation and must not delay ticket creation.
  void updateChannelTopic(channel, ticket, {}, client);

  const embed = ticketOpenedEmbed(client, { user, ticketType, priority, count: ticket.id, answers });
  const ticketEmbeds = [embed];
  // The open-state artwork belongs to the same message as the ticket controls:
  // Discord renders all embeds (including the banner image) before components.
  const openBanner = buildTicketBanner(client, 'open');
  if (openBanner) ticketEmbeds.push(openBanner.embed);
  const buttons = buildTicketButtons(client, false, ticket);
  const messageComponents = [buttons];

  // Keep the notification preference directly below the ticket controls,
  // instead of creating a separate explanatory message for every ticket.
  if (cfg.userNotifications?.enabled) {
    const { buildNotifyButton } = require('../components/buttons/notifyToggle');
    messageComponents.push(new ActionRowBuilder().addComponents(buildNotifyButton(false, client)));
  }

  const configuredPingRoles = Array.isArray(cfg.roleToPingWhenOpenedId)
    ? cfg.roleToPingWhenOpenedId
    : getEffectiveStaffRoles(ticketType, cfg);
  const pingRoles = cfg.pingRoleWhenOpened === false
    ? []
    : [...new Set(configuredPingRoles)].filter(id => guild.roles.cache.has(id));
  const pingContent = [
    `<@${user.id}>`,
    ...pingRoles.map(id => `<@&${id}>`),
  ].join(' ');

  try {
    await channel.send({
      content: pingContent,
      allowedMentions: { users: [user.id], roles: pingRoles, parse: [], repliedUser: false },
      embeds: ticketEmbeds,
      ...(openBanner?.files.length ? { files: openBanner.files } : {}),
      components: messageComponents,
    });
  } catch (error) {
    client.logger.error(`[openTicket] Could not publish the ticket's main message: ${error.message}`);
    await db.closeTicket(channel.id, client.user.id, 'No se pudo publicar el mensaje inicial del ticket.', null).catch(dbError =>
      client.logger.error(`[openTicket] Could not mark incomplete ticket as closed: ${dbError.message}`)
    );
    await channel.delete('Limpieza: no se pudo publicar el mensaje principal del ticket.').catch(cleanupError =>
      client.logger.error(`[openTicket] Could not remove incomplete channel ${channel.id}: ${cleanupError.message}`)
    );
    return null;
  }
  void sendTicketEventLog(client, channel, ticket, 'opened', user.id, { 'Prioridad inicial': priority });
  return channel;
}

// ─── Close ────────────────────────────────────────────────────────────────────

// Narrow duplicate-close guard only. Other ticket actions do not acquire a
// shared per-ticket lock and are never queued or rejected by withTicketActionLock.
// A duplicate close is ignored while the first close is already processing, to
// avoid generating duplicate transcripts, DMs and rating requests.
/**
 * Start presentation refreshes immediately. They are deliberately not chained:
 * a slow Discord message edit must never hold the next claim/release refresh.
 * Each refresh reads the current database row before rendering, so an older
 * scheduled update cannot intentionally render a stale assignee.
 */
const ticketPresentationQueues = new Map();

function scheduleTicketPresentation(client, channelId, label, operations) {
  // Serialize only cosmetic Discord updates per channel. Permission mutations
  // and SQLite writes remain in the foreground and are never queued here.
  // This prevents priority/type renames and rapid summary edits from racing.
  const previous = ticketPresentationQueues.get(channelId) ?? Promise.resolve();
  const current = previous.catch(() => null).then(async () => {
    const results = await Promise.allSettled(operations.map(operation => {
      try {
        return Promise.resolve(operation());
      } catch (error) {
        return Promise.reject(error);
      }
    }));
    for (const result of results) if (result.status === 'rejected') {
      client?.logger?.warn?.(`[${label}] No se pudo actualizar la presentación: ${result.reason?.message ?? result.reason}`);
    }
  });
  ticketPresentationQueues.set(channelId, current);
  void current.finally(() => {
    if (ticketPresentationQueues.get(channelId) === current) ticketPresentationQueues.delete(channelId);
  });
  return current;
}

/**
 * Compatibility wrapper retained for existing action call sites.
 * It intentionally does not acquire a per-ticket lock or queue: every action
 * starts immediately instead of being rejected with "acción en curso".
 *
 * Ticket state is still re-read and validated by each operation before writes.
 * Concurrent actions can race, so the operation-level state checks remain
 * essential; this wrapper must never silently reintroduce a lock.
 */
async function withTicketActionLock(channelId, action, operation) {
  return operation();
}

const ticketStateTransitionChannels = new Set();

/**
 * A narrow, non-queuing guard for permission mutations. It coordinates lock,
 * unlock, participant edits and lifecycle transitions without serializing the
 * rest of the ticket actions or leaving interactions waiting behind a queue.
 */
async function withTicketPermissionTransition(channelId, action, operation) {
  if (!channelId) throw new Error('No se pudo identificar el canal del ticket.');
  if (ticketStateTransitionChannels.has(channelId)) {
    throw new Error('Ya se está modificando el acceso de este ticket. Espera a que termine e inténtalo de nuevo.');
  }
  ticketStateTransitionChannels.add(channelId);
  try {
    return await operation();
  } finally {
    ticketStateTransitionChannels.delete(channelId);
  }
}

/**
 * Resolve once no close is in progress, or after timeoutMs. Used on shutdown so
 * a SIGTERM does not cut a close off between the Discord changes and the DB write.
 */
const pendingCloseOperations = new Set();

async function waitForPendingCloses(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (pendingCloseOperations.size > 0 && Date.now() < deadline) {
    await Promise.race([
      Promise.allSettled([...pendingCloseOperations]),
      new Promise(resolve => setTimeout(resolve, Math.min(100, Math.max(1, deadline - Date.now())))),
    ]);
  }
  return pendingCloseOperations.size === 0;
}

async function generateCloseTranscriptInBackground(client, channel, ticket, closer, reason) {
  try {
    const transcriptTicket = {
      ...ticket,
      closed_at: ticket.closed_at ?? Date.now(),
      closed_by: ticket.closed_by ?? closer?.id ?? null,
      close_reason: ticket.close_reason ?? reason ?? null,
    };
    const messages = await fetchAllMessages(channel);
    const transcriptData = await transcriptAttachments(channel, client, messages);
    const transcriptHtml = await generateTranscript(
      channel, transcriptTicket, channel.guild.name,
      client.config.transcriptDesign, transcriptData.attachmentUrls,
      client.config.transcriptLang, client.config.mainColor, messages, {},
    );
    if (!transcriptHtml) return;

    const fallbackHtml = isMskConfigured()
      ? await generateTranscript(
          channel, transcriptTicket, channel.guild.name,
          client.config.transcriptDesign, transcriptData.fallbackAttachmentUrls,
          client.config.transcriptLang, client.config.mainColor, messages, {},
        )
      : transcriptHtml;
    const storedHtml = fallbackHtml || transcriptHtml;
    await db.setTicketTranscript(channel.id, storedHtml);

    let transcriptUrl = null;
    if (isMskConfigured()) {
      const uploaded = await uploadTranscript({
        ticketId: ticket.id,
        transcriptHtml,
        attachments: transcriptData.attachments,
      });
      if (uploaded.success) transcriptUrl = uploaded.url;
      else client.logger.warn(`[performClose] Background transcript upload failed: ${uploaded.error}`);
    }

    if (client.config.logs && client.config.logsChannelId) {
      const logChannel = await channel.guild.channels.fetch(client.config.logsChannelId).catch(() => null);
      if (logChannel?.send) {
        const file = buildTranscriptFile(client, transcriptTicket, storedHtml);
        const payload = {};
        if (transcriptUrl) payload.content = `Transcripción del ticket #${ticket.id}: ${transcriptUrl}`;
        if (file) payload.files = [file];
        if (payload.content || payload.files) {
          await logChannel.send(payload).catch(error =>
            client.logger.error(`[performClose] Could not deliver background transcript: ${error.message}`)
          );
        }
      }
    }
    client.logger.info(`[performClose] Background transcript generated for ticket #${ticket.id}.`);
  } catch (error) {
    client.logger.error('[performClose] Background transcript generation failed:', error);
  }
}

async function performClose(client, channel, ticket, closer, reason, knownOpeningMessage = null) {
  const operation = performCloseUnlocked(client, channel, ticket, closer, reason, knownOpeningMessage);
  pendingCloseOperations.add(operation);
  try {
    return await operation;
  } finally {
    pendingCloseOperations.delete(operation);
  }
}

async function performCloseUnlocked(client, channel, ticket, closer, reason, knownOpeningMessage = null) {
  const channelId = ticket?.channel_id ?? channel?.id ?? null;

  if (channelId) {
    if (ticketStateTransitionChannels.has(channelId)) {
      throw new Error('Ya hay un cambio de estado en curso para este ticket. Espera a que termine.');
    }
    ticketStateTransitionChannels.add(channelId);
  }

  try {
    // Re-read the complete row immediately before closing. This protects
    // against state changes made just before this action started.
    const fresh = ticket?.id != null
      ? await db.getTicketById(ticket.id)
      : await db.getTicketByChannel(channelId);
    if (!fresh || fresh.status !== 'open') return null;
    return await performCloseInner(client, channel, fresh, closer, reason, knownOpeningMessage);
  } finally {
    if (channelId) ticketStateTransitionChannels.delete(channelId);
  }
}

async function shouldSendRatingRequest(ticketId, client) {
  try {
    const existingRating = await db.getRating(ticketId);
    if (existingRating) {
      client?.logger?.info?.(`[Rating] Skipped rating request for ticket #${ticketId}; it has already been rated.`);
      return false;
    }
    return true;
  } catch (error) {
    // If the database cannot confirm that no rating exists, fail closed: do not
    // create another rating prompt that could distort staff statistics.
    client?.logger?.warn?.(`[Rating] Could not check existing rating for ticket #${ticketId}; request suppressed: ${error.message}`);
    return false;
  }
}

async function performCloseInner(client, channel, ticket, closer, reason, knownOpeningMessage = null) {
  const cfg = client.config.closeOption ?? {};

  // 1. Keep the main ticket summary and its state menu; disable auxiliary controls.
  let mainTicketMessage = null;
  try {
    mainTicketMessage = knownOpeningMessage ?? await findTicketMainMessage(channel, client);
    // Auxiliary controls are cosmetic. Do not hold ticket closure while
    // scanning channel history; disable them in the background.
    void findTicketAuxiliaryMessages(channel, client, mainTicketMessage?.id)
      .then(auxiliary => Promise.allSettled(
        auxiliary.map(message => message.edit({ components: [] }))
      ))
      .catch(error => client.logger.warn(`[performClose] Could not refresh auxiliary controls: ${error.message}`));
  } catch (error) {
    client.logger.warn(`[performClose] Could not refresh auxiliary controls: ${error.message}`);
  }

  // 2. Transcript generation is deliberately deferred until after the close is committed.
  const transcriptUrl = null;

  // 3. Commit the same state transition as upstream MSK first. Permission
  // cleanup is best-effort: one stale participant overwrite must not cancel the
  // close or leave the ticket open in SQLite.
  await db.closeTicket(channel.id, closer.id, reason, null);
  const updatedTicket = await db.getTicketByChannel(channel.id)
    ?? { ...ticket, status: 'closed', closed_by: closer?.id ?? null, closed_at: Date.now(), close_reason: reason ?? null };
  await editParticipantAccess(client, channel, ticket, { ViewChannel: false, SendMessages: false });

  // Transcript generation, attachment processing and optional hosting run independently.
  if (cfg.createTranscript) {
    void generateCloseTranscriptInBackground(client, channel, ticket, closer, reason);
  }

  // Legacy banner cleanup is cosmetic and must not delay closure.
  void removeStandaloneTicketBanners(channel, client);

  // 4. Update the persistent summary in place so questions and answers remain visible.
  const deleteRow = buildClosedButtons(client);
  const closedBanner = buildTicketBanner(client, 'closed');
  const bannerMarker = 'Café Soporte • Banner ticket:';
  if (mainTicketMessage) {
    const previousEmbed = mainTicketMessage.embeds[0];
    const fields = buildClosedTicketFields(previousEmbed.fields ?? [], ticket, closer, reason, client);
    const closedEmbed = EmbedBuilder.from(previousEmbed)
      .setTitle(client.t('embeds.ticketClosed.title'))
      .setColor(parseColor(client.config.embedColors?.ticketClosed ?? '#6E473B'))
      .setFields(fields);
    // Replace the old open-state banner in-place instead of posting a second banner.
    const preservedEmbeds = mainTicketMessage.embeds.slice(1)
      .filter(embed => !embed.footer?.text?.startsWith(bannerMarker))
      .map(embed => EmbedBuilder.from(embed));
    if (closedBanner) preservedEmbeds.push(closedBanner.embed);
    const editPayload = {
      embeds: [closedEmbed, ...preservedEmbeds],
      components: buildTicketMessageComponents(client, updatedTicket, deleteRow),
      attachments: [],
      ...(closedBanner?.files.length ? { files: closedBanner.files } : {}),
    };
    try {
      await mainTicketMessage.edit(editPayload);
    } catch (error) {
      client.logger.error(`[performClose] Could not update the ticket summary: ${error.message}`);
      // Never create a second persistent summary when Discord's edit result is
      // ambiguous (the request may have succeeded despite a transport error).
      // Keep the existing message as the sole source of truth.
      client.logger.warn('[performClose] Summary edit failed; skipped fallback send to prevent duplicates.');
    }
  } else {
    await channel.send({
      embeds: [
        ticketClosedEmbed(client, { closer, reason }),
        ...(closedBanner ? [closedBanner.embed] : []),
      ],
      components: buildTicketMessageComponents(client, updatedTicket, deleteRow),
      ...(closedBanner?.files.length ? { files: closedBanner.files } : {}),
    });
  }

  // Rename is part of the lifecycle transition, not detached work. Await it before
  // performClose resolves so an immediate reopen cannot be overwritten by a late
  // "closed-" rename from this close operation.
  const baseName = String(channel.name ?? 'ticket').replace(/^(?:closed-)+/iu, '');
  const closedName = buildClosedChannelName(baseName, updatedTicket.priority);
  await channel.setName(closedName).catch(err =>
    client.logger.warn(`[performClose] setName failed: ${err.message}`)
  );

  // Logs, DMs and ratings are optional secondary work and remain detached.
  void (async () => {
      const duration = updatedTicket.closed_at - updatedTicket.created_at;
    
      // 6. Send to log channel
      if (client.config.logs && client.config.logsChannelId) {
        const logChannel = await channel.guild.channels.fetch(client.config.logsChannelId).catch(() => null);
        if (logChannel) {
          const logPayload = {
            embeds: [ticketLogEmbed(client, { ticket: updatedTicket, closer, reason, duration, transcriptUrl })],
          };
          // The HTML transcript is delivered by the detached background task.
          await logChannel.send(logPayload).catch(err => client.logger.error('[performClose] Failed to send log:', err));
        } else {
          client.logger.warn('[performClose] Log channel not found.');
        }
      }
    
      // 7. DM the ticket creator — only when dmUser is on. The transcript (link or
      //    file) is included only when transcriptToUser allows it.
      if (cfg.dmUser) {
        try {
          const creator = await channel.guild.members.fetch(ticket.creator_id);
    
          const dmPayload = {
            embeds: [ticketClosedDMEmbed(client, {
              count: ticket.id, type: ticket.type, closer, reason,
              transcriptUrl: null,
            })],
          };
    
          await creator.user.send(dmPayload);
          client.logger.info(`[performClose] Close notification DM sent to ${creator.user.tag} (without transcript).`);
        } catch (err) {
          client.logger.warn(`[performClose] Could not DM creator (${ticket.creator_id}): ${err.message}`);
        }
      }
    
      // 8. A ticket receives one rating request for its entire lifecycle.
      // Reopening and closing it again must never generate another opportunity to rate.
      const ratingCfg = client.config.ratingSystem;
      if (ratingCfg?.enabled && await shouldSendRatingRequest(ticket.id, client)) {
        const ratingRow = buildRatingRow(ticket.id);
        const ratingEmbed = ratingRequestEmbed(client, { count: ticket.id });
        let ratingSentByDm = false;
        if (ratingCfg.dmUser) {
          try {
            const creator = await channel.guild.members.fetch(ticket.creator_id);
            await creator.user.send({ embeds: [ratingEmbed], components: [ratingRow] });
            ratingSentByDm = true;
            client.logger.info(`[performClose] Rating DM sent to ${creator.user.tag}`);
          } catch (err) {
            client.logger.warn(`[performClose] Could not send rating DM (${ticket.creator_id}): ${err.message}`);
          }
        }
        if (!ratingSentByDm) {
          await channel.permissionOverwrites.edit(ticket.creator_id, {
            ViewChannel: true, ReadMessageHistory: true, SendMessages: false,
          }).catch(error => client.logger.warn(`[Rating] Could not grant read-only access to ${ticket.creator_id}: ${error.message}`));
          await channel.send({
            content: `<@${ticket.creator_id}>`,
            embeds: [ratingEmbed],
            components: [ratingRow],
            allowedMentions: { users: [ticket.creator_id], parse: [], repliedUser: false },
          }).catch(error => client.logger.warn(`[Rating] Could not publish in-channel request: ${error.message}`));
        }
      }

  })().catch(error => client.logger.warn(`[performClose] Secondary close tasks failed: ${error.message}`));

  return updatedTicket;
}

/**
 * Normalize the closed summary into one clean open-state field set.
 * Older tickets may use mixed-case labels while the current close flow writes
 * uppercase labels; compare case-insensitively to avoid duplicate state fields.
 */
function buildReopenedTicketFields(existingFields, ticket = null, client = null) {
  const metadata = new Set([
    'estado', 'status', 'motivo de cierre', 'cerrado por',
    'responsable', 'encargado', 'assignee', 'tipo', 'type',
    'prioridad', 'priority',
  ]);
  const fields = (existingFields ?? []).filter(field => !metadata.has(normalizeFieldName(field)));
  const original = existingFields ?? [];
  const first = names => original.find(field => names.includes(normalizeFieldName(field)));
  const assignee = ticket?.claimed_by
    ? `<@${ticket.claimed_by}>`
    : (first(['responsable', 'encargado', 'assignee'])?.value ?? 'Sin asignar');
  const typeValue = ticket && client
    ? (client.config.ticketTypes?.find(type => type.codeName === ticket.type)?.name || ticket.type)
    : first(['tipo', 'type'])?.value;
  const priorityValue = ticket?.priority && client
    ? `${priorityEmoji(ticket.priority)} ${client.t(`priorities.${ticket.priority}`)}`
    : first(['prioridad', 'priority'])?.value;
  fields.push({ name: 'RESPONSABLE', value: String(assignee).slice(0, 1024), inline: true });
  if (typeValue != null) fields.push({ name: 'TIPO', value: String(typeValue).slice(0, 1024), inline: true });
  if (priorityValue != null) fields.push({ name: 'PRIORIDAD', value: String(priorityValue).slice(0, 1024), inline: true });
  fields.push({ name: 'ESTADO', value: 'ABIERTO', inline: true });
  return fields;
}

// ─── Reopen ─────────────────────────────────────────────────────────────────────

/**
 * Reopen a previously closed ticket.
 * Restores the creator's channel access, keeps the channel in the shared category,
 * renames it (drops the "closed-" prefix) and posts a fresh button row.
 *
 * @param {object} client
 * @param {import('discord.js').TextChannel} channel
 * @param {object} ticket    The ticket row (status === 'closed')
 * @param {import('discord.js').User} reopener
 */
async function performReopen(client, channel, ticket, reopener) {
  const channelId = channel?.id ?? ticket?.channel_id ?? null;
  if (!channelId) throw new Error('No se pudo identificar el ticket que se desea reabrir.');
  if (ticketStateTransitionChannels.has(channelId)) {
    throw new Error('Ya hay un cambio de estado en curso para este ticket. Espera a que termine.');
  }
  ticketStateTransitionChannels.add(channelId);
  try {
    return await performReopenUnlocked(client, channel, ticket, reopener);
  } finally {
    ticketStateTransitionChannels.delete(channelId);
  }
}

async function performReopenUnlocked(client, channel, ticket, reopener) {
  const fresh = await db.getTicketByChannel(channel.id);
  if (!fresh || fresh.status !== 'closed') {
    throw new Error('El ticket ya no está cerrado o ya fue reabierto.');
  }
  if ((client.config.reopenOption?.whoCanReopen ?? 'STAFFONLY') === 'STAFFONLY' && reopener?.id) {
    const actor = channel.guild.members.cache?.get(reopener.id)
      ?? await channel.guild.members.fetch(reopener.id).catch(() => null);
    if (!actor || !(await client.isStaffIn(actor, channel.id, fresh))) {
      throw new Error(client.t('messages.onlyStaff'));
    }
  }
  ticket = fresh;

  // Match upstream MSK's lifecycle order: restore the creator's and added
  // participants' access first, then persist the open state. If the permission
  // operation itself throws, the database remains closed instead of advertising
  // an open ticket whose requester still cannot access the channel.
  await editParticipantAccess(client, channel, fresh, {
    ViewChannel: true,
    SendMessages: !fresh.locked,
  });
  await db.reopenTicket(channel.id);
  const updated = await db.getTicketByChannel(channel.id)
    ?? { ...fresh, status: 'open', closed_by: null, closed_at: null, close_reason: null };
  if (updated.status !== 'open') throw new Error('La base de datos no confirmó la reapertura del ticket.');
  void sendTicketEventLog(client, channel, updated, 'reopened', reopener?.id);

  // 3. The ticket remains in the one shared ticket category.

  // Reopen presentation is part of the action flow, matching MSK's awaited summary update.
      // Remove standalone banners left by older versions before rebuilding the main embed.
      await removeStandaloneTicketBanners(channel, client);
    
      // 4. Restore the same summary message and its contextual action menu.
      const buttons = buildTicketButtons(client, !!updated.claimed_by, updated);
      const mainMessage = await findTicketMainMessage(channel, client);
      if (mainMessage) {
        const previousEmbed = mainMessage.embeds[0];
        const fields = buildReopenedTicketFields(previousEmbed.fields ?? [], updated, client);
        const openBanner = buildTicketBanner(client, 'open');
        const preservedEmbeds = mainMessage.embeds.slice(1)
          .filter(embed => !embed.footer?.text?.startsWith('Café Soporte • Banner ticket:'))
          .map(embed => EmbedBuilder.from(embed));
        if (openBanner) preservedEmbeds.push(openBanner.embed);
        const reopenedEmbed = EmbedBuilder.from(previousEmbed)
          .setTitle(client.t('embeds.ticketOpened.title'))
          .setColor(parseColor(client.config.embedColors?.ticketReopened ?? client.config.mainColor ?? '#B86B2B'))
          .setFields(fields);
        const reopenPayload = {
          embeds: [reopenedEmbed, ...preservedEmbeds],
          components: buildTicketMessageComponents(client, updated, buttons),
          attachments: [],
          ...(openBanner?.files.length ? { files: openBanner.files } : {}),
        };
        await mainMessage.edit(reopenPayload).catch(async error => {
          client.logger.error(`[performReopen] Could not update the ticket summary: ${error.message}`);
          // The edit may have reached Discord even when its response failed.
          // Do not post a replacement summary: that could create a duplicate.
          client.logger.warn('[performReopen] Summary edit failed; skipped fallback send to prevent duplicates.');
        });
      } else {
        await channel.send({
          embeds: [ticketReopenedEmbed(client, { reopener })],
          components: buildTicketMessageComponents(client, updated, buttons),
        });
      }
    
    
      // 5. Restore channel topic (priority/claim)
      await updateChannelTopic(channel, updated, {}, client);
    
      // 6. Restore the open name. Remove repeated legacy prefixes defensively;
      // withPriorityChannelName normalizes any existing priority marker.
      const restoredName = buildReopenedChannelName(channel.name, updated.priority);
      await channel.setName(restoredName).catch(err =>
        client.logger.warn(`[performReopen] setName failed: ${err.message}`)
      );
    
      client.logger.info(`[Reopen] Ticket #${updated.id} reopened by ${reopener.tag}`);

}

// ─── Move ─────────────────────────────────────────────────────────────────────

async function performMove(client, channel, ticket, newType, movedBy) {
  return withTicketPermissionTransition(channel?.id ?? ticket?.channel_id, 'move', () =>
    performMoveUnlocked(client, channel, ticket, newType, movedBy)
  );
}

async function performMoveUnlocked(client, channel, ticket, newType, movedBy) {
  if (!channel) throw new Error('[performMove] No se pudo obtener el canal del ticket.');

  const fresh = await db.getTicketByChannel(channel.id);
  if (!fresh || fresh.status !== 'open') throw new Error('El ticket ya no está abierto.');
  const actorId = movedBy?.id;
  if (actorId) {
    const actor = channel.guild.members.cache?.get(actorId)
      ?? await channel.guild.members.fetch(actorId).catch(() => null);
    if (!actor || !(await client.isStaffIn(actor, channel.id, fresh))) {
      throw new Error(client.t('messages.onlyStaff'));
    }
  }
  if (!newType || newType.enabled === false || fresh.type === newType.codeName) {
    throw new Error('El tipo de destino no es válido.');
  }

  const cfg = client.config;
  const oldType = (cfg.ticketTypes ?? []).find(type => type.codeName === fresh.type);
  const oldStaffRoles = getEffectiveStaffRoles(oldType, cfg).filter(id => channel.guild.roles.cache.has(id) && !client.supervisorRoleIds?.has(id));
  const newStaffRoles = getEffectiveStaffRoles(newType, cfg).filter(id => channel.guild.roles.cache.has(id) && !client.supervisorRoleIds?.has(id));
  const oldDenied = (oldType?.cantAccess ?? []).filter(id => channel.guild.roles.cache.has(id) && !client.supervisorRoleIds?.has(id));
  const newDenied = (newType.cantAccess ?? []).filter(id => channel.guild.roles.cache.has(id) && !client.supervisorRoleIds?.has(id));

  // A claimed ticket may only move to a type whose team also includes the
  // current assignee. Otherwise that person could retain channel access while
  // losing the bot's type-aware staff authorization.
  if (fresh.claimed_by) {
    const assignee = channel.guild.members.cache?.get(fresh.claimed_by)
      ?? await channel.guild.members.fetch(fresh.claimed_by).catch(() => null);
    if (!assignee || !client.isStaff(assignee, newType)) {
      throw new Error('El encargado actual no pertenece al equipo del tipo de destino. Transfiere o libera el ticket antes de moverlo.');
    }
  }

  const staffMemberOverwrites = [...channel.permissionOverwrites.cache.values()].filter(overwrite =>
    overwrite.type === OverwriteType.Member &&
    overwrite.id !== client.user.id &&
    overwrite.id !== fresh.creator_id
  );
  const staffMemberRecords = await Promise.all(staffMemberOverwrites.map(async overwrite => {
    const member = channel.guild.members.cache?.get(overwrite.id)
      ?? await channel.guild.members.fetch(overwrite.id).catch(() => null);
    return { id: overwrite.id, member };
  }));
  const staffMemberIds = staffMemberRecords
    .filter(({ member }) => member && !client.isSupervisor?.(member) &&
      !client.isAdminUser?.(member) && (client.isStaff(member, oldType) || client.isStaff(member, newType)))
    .map(({ id }) => id);
  const staffMembersById = new Map(staffMemberRecords.map(record => [record.id, record.member]));

  const supervisorRoleIds = [...(client.supervisorRoleIds ?? [])].filter(id => channel.guild.roles.cache.has(id));
  // Reuse the member records already fetched above; do not repeat Discord
  // member lookups for the same explicit overwrites during a type change.
  const supervisorMemberIds = staffMemberRecords
    .filter(({ member }) => member && client.isSupervisor?.(member))
    .map(({ id }) => id);
  const privilegedMemberIds = await getPrivilegedMemberIds(client, channel.guild, [fresh.creator_id]);
  const touched = [...new Set([
    ...oldStaffRoles, ...newStaffRoles, ...oldDenied, ...newDenied,
    ...supervisorRoleIds, ...supervisorMemberIds, ...privilegedMemberIds,
    ...staffMemberIds, ...(fresh.claimed_by ? [fresh.claimed_by] : []),
  ])];
  const snapshots = touched.map(id => captureOverwrite(channel, id));

  try {
    // Build the final overwrite operation per Discord ID. The map preserves
    // the previous sequential precedence while allowing unrelated REST edits
    // to run concurrently.
    const permissionOperations = new Map();
    const setOperation = (id, operation) => permissionOperations.set(id, operation);
    const fullAccess = {
      ViewChannel: true,
      SendMessages: true,
      SendMessagesInThreads: true,
      ReadMessageHistory: true,
      AttachFiles: true,
      EmbedLinks: true,
    };

    for (const roleId of oldStaffRoles.filter(id => !newStaffRoles.includes(id))) {
      setOperation(roleId, () => channel.permissionOverwrites.delete(roleId));
    }
    for (const roleId of newStaffRoles) {
      setOperation(roleId, () => channel.permissionOverwrites.edit(roleId, fresh.claimed_by
        ? {
            ViewChannel: false,
            SendMessages: false,
            SendMessagesInThreads: false,
            CreatePublicThreads: false,
            CreatePrivateThreads: false,
          }
        : {
            ViewChannel: true,
            SendMessages: false,
            SendMessagesInThreads: false,
            CreatePublicThreads: false,
            CreatePrivateThreads: false,
            ReadMessageHistory: true,
          }));
    }
    for (const roleId of oldDenied.filter(id => !newDenied.includes(id))) {
      setOperation(roleId, () => channel.permissionOverwrites.delete(roleId));
    }
    for (const roleId of newDenied) {
      setOperation(roleId, () => channel.permissionOverwrites.edit(roleId, { ViewChannel: false }));
    }

    for (const memberId of staffMemberIds) {
      if (memberId === fresh.claimed_by) continue;
      const member = staffMembersById.get(memberId);
      if (member && client.isStaff(member, newType)) {
        setOperation(memberId, () => channel.permissionOverwrites.edit(memberId, fresh.claimed_by
          ? { ViewChannel: false, SendMessages: false, SendMessagesInThreads: false }
          : { ViewChannel: true, SendMessages: false, SendMessagesInThreads: false }));
      } else {
        setOperation(memberId, () => channel.permissionOverwrites.cache.has(memberId)
          ? channel.permissionOverwrites.delete(memberId)
          : Promise.resolve());
      }
    }

    // Legacy claimed tickets may not yet have an explicit assignee overwrite.
    if (fresh.claimed_by) {
      setOperation(fresh.claimed_by, () => channel.permissionOverwrites.edit(fresh.claimed_by, fullAccess));
    }
    for (const roleId of supervisorRoleIds) {
      setOperation(roleId, () => channel.permissionOverwrites.edit(roleId, fullAccess));
    }
    for (const memberId of new Set([...supervisorMemberIds, ...privilegedMemberIds])) {
      setOperation(memberId, () => channel.permissionOverwrites.edit(memberId, fullAccess));
    }

    const results = await Promise.allSettled(
      [...permissionOperations.values()].map(operation => operation())
    );
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
    await db.setType(channel.id, newType.codeName);
  } catch (error) {
    await restoreOverwrites(channel, snapshots);
    throw new Error(`No se pudieron actualizar los permisos del tipo de ticket; se restauraron los anteriores: ${error.message}`);
  }

  const updated = { ...fresh, type: newType.codeName };
  void sendTicketEventLog(client, channel, updated, 'moved', movedBy?.id, { 'Tipo anterior': fresh.type, 'Tipo nuevo': newType.name || newType.codeName });
  // Type/permission state is already committed. Rename, notice and summary
  // are presentation tasks; run them in the per-channel background queue.
  await scheduleTicketPresentation(client, channel.id, 'Move', [
    async () => {
      const renamedForType = replaceTicketTypeInChannelName(
        channel.name, oldType, newType, cfg.ticketTypes, updated.priority
      );
      if (renamedForType !== channel.name) await channel.setName(renamedForType);
    },
  ]);
  await sendTicketActionNotice(
    client, channel, 'Tipo de ticket actualizado',
    `**${movedBy ? `<@${movedBy.id}>` : 'El equipo'}** cambió el tipo de **${oldType?.name ?? fresh.type}** a **${newType.name}**.`
  );
  client.logger.info(`[Move] Ticket #${fresh.id} ${fresh.type} → ${newType.codeName} by ${movedBy.tag}`);

  return updated;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Mirror of the MSK upload route's allow-list. Types the server would reject
// are skipped here so a single unsupported file can't fail the whole upload —
// but a skipped file keeps the signed Discord CDN link in the transcript, which
// dies ~24h after the ticket closes. So this list has to actually cover what
// people attach to support tickets (configs, scripts, archives, logs), not just
// screenshots.
//
// Kept in sync with the server, which is the authority:
//   msk-shop  lib/transcriptGuards.ts        (upload route rejects the whole
//                                             request with 400 over one unknown
//                                             extension)
//   Apache    <Directory …/transcripts>      FilesMatch, main vhost + the
//                                             custom-domain template
//                                             (scripts/vhost-create.sh)
// Widen the server side FIRST, then this one.
//
// Deliberately absent: html/htm/svg (active content in the page origin) and
// executables (exe/bat/cmd/ps1/sh/jar/msi/apk) — the transcript host must not
// become a malware mirror. Non-media types are served as an octet-stream
// download, never rendered.
const ALLOWED_ATTACHMENT_EXTS = new Set([
  // images (always inline — the transcript renders every image/* as an <img>)
  'png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'bmp', 'avif',
  'tif', 'tiff', 'ico', 'heic', 'heif',
  'pdf',
  // media the browser can play in place
  'mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'm4a', 'flac', 'opus',
  // archives
  'zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst',
  // plain text, logs, tabular
  'txt', 'log', 'md', 'csv', 'conf', 'properties', 'patch', 'diff',
  // code and configuration
  'lua', 'js', 'ts', 'css', 'json', 'xml', 'sql', 'cfg', 'ini', 'toml',
  'yml', 'yaml',
  // GTA / FiveM resource formats
  'meta', 'ymap', 'ytyp', 'ytd', 'yft', 'ydr', 'ydd', 'ybn', 'ycd', 'ynv',
  'rpf', 'fxap',
  // databases
  'db', 'sqlite',
  // media the browser can't play in place
  'mkv', 'avi', 'wmv', 'mpg', 'mpeg', 'm4v',
  // documents
  'docx', 'xlsx', 'pptx', 'odt', 'ods',
]);

/** Lowercased, allow-listed file extension or null. */
function safeAttachmentExt(name) {
  const ext = path.extname(name || '').slice(1).toLowerCase();
  return ALLOWED_ATTACHMENT_EXTS.has(ext) ? ext : null;
}

// Fallback attachment budget, used only when the tier's real cap is unknown:
// no API key, the MSK server unreachable at startup, or a server too old to
// report its limits. Deliberately small, because guessing high would cost the
// whole transcript.
const ATTACHMENT_FALLBACK_BUDGET_BYTES = 100 * 1024 * 1024;

/**
 * How many bytes of attachments this bot may upload with one transcript.
 *
 * The server rejects the WHOLE upload with 413 once the tier's cap is exceeded,
 * so the bot has to stop below it. The cap comes from the server together with
 * the tier (`/api/verify/status`), which is why it is not duplicated here: a
 * second copy of those numbers is how a Business guild ends up uploading the
 * 100 MB of a tier it left long ago, and how a Basic guild uploads attachments
 * its tier does not allow at all — losing the entire hosted transcript to a 413
 * over a single screenshot.
 *
 * Returns 0 when the tier allows no attachments. Callers must treat that as
 * "collect nothing", not as "no limit".
 *
 * @param {object} client
 * @returns {number} budget in bytes, 0 = attachments not allowed
 */
function resolveAttachmentBudget(client) {
  const limits = client?.tierLimits;
  if (!limits) return ATTACHMENT_FALLBACK_BUDGET_BYTES;

  if (limits.attachments === false) return 0;

  const cap = limits.attachmentMaxBytes;
  if (typeof cap !== 'number' || !Number.isFinite(cap) || cap < 0) {
    return ATTACHMENT_FALLBACK_BUDGET_BYTES;
  }
  return cap;
}

async function getTranscriptAttachmentBuffer(attachment, downloadCache) {
  const key = String(attachment.id);
  if (downloadCache.has(key)) return downloadCache.get(key);
  const pending = (async () => {
    const response = await fetch(attachment.url, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return null;
    return Buffer.from(await response.arrayBuffer());
  })();
  downloadCache.set(key, pending);
  return pending;
}

/**
 * Collect all attachments from the channel messages.
 * These are sent to the MSK API so premium users can download them from the
 * transcript. Each gets a stable UUID + extension so the transcript HTML can
 * link the stored copy (attachments/<uuid>.<ext>) — see performClose.
 * @param {import('discord.js').TextChannel} channel
 * @param {object} client
 * @returns {Promise<Array<{id: string, discordId: string, ext: string, name: string, data: Buffer, mimeType: string}>>}
 */
async function collectAttachments(channel, client, providedMessages = null, downloadCache = new Map()) {
  if (!isMskConfigured()) return [];

  const budget = resolveAttachmentBudget(client);
  // Basic allows no attachments. Sending them anyway made the server answer 413
  // for the whole request, so a single image cost the hosted transcript.
  if (budget === 0) return [];

  try {
    const attachments = [];
    let totalBytes = 0;
    const messages = providedMessages ?? await fetchAllMessages(channel);

      for (const msg of messages) {
        for (const att of msg.attachments.values()) {
          // Skip types the server would reject — keeps the upload from failing
          // wholesale over one unsupported file (it falls back to the Discord
          // link in the transcript).
          const ext = safeAttachmentExt(att.name);
          if (!ext) {
            client.logger?.debug?.(`[collectAttachments] Skipped ${att.name} (type not allow-listed)`);
            continue;
          }
          // Discord reports the size up front, so an oversized file costs no
          // download at all.
          if (totalBytes + (att.size ?? 0) > budget) {
            client.logger?.warn(`[collectAttachments] Skipped ${att.name} — transcript attachment budget reached.`);
            continue;
          }
          try {
            const buffer = await getTranscriptAttachmentBuffer(att, downloadCache);
            if (!buffer) continue;
            totalBytes  += buffer.length;
            attachments.push({
              id:        randomUUID(),
              discordId: att.id,
              ext,
              name:      att.name,
              data:      buffer,
              mimeType:  att.contentType ?? 'application/octet-stream',
            });
          } catch (err) {
            client.logger?.warn(`[collectAttachments] Failed to fetch ${att.name}: ${err.message}`);
          }
        }
      }

    return attachments;
  } catch (err) {
    client.logger?.warn(`[collectAttachments] Error: ${err.message}`);
    return [];
  }
}

// Without an API key the transcript is a standalone HTML file, so its images
// have to live inside it: the Discord CDN links are signed and expire after
// ~24 h, and with deleteOnClose they die with the channel seconds later.
// Raw budget, base64 adds a third: 5 MB of images stays under the 9 MB file cap.
const INLINE_IMAGE_BUDGET_BYTES = 5 * 1024 * 1024;
const INLINE_ATTACHMENT_BUDGET_BYTES = 5 * 1024 * 1024;

/**
 * Discord attachment id → data URI for the images of a channel, oldest first,
 * until the budget is used up. Images past the budget keep their CDN link.
 * @returns {Promise<Map<string, string>>}
 */
async function collectInlineImages(channel, client, providedMessages = null, downloadCache = new Map()) {
  const inlineFiles = new Map();
  try {
    const messages = providedMessages ?? await fetchAllMessages(channel);

    let totalBytes = 0;
    for (const msg of messages) {
      for (const att of msg.attachments.values()) {
        // Keep the fallback self-contained for ordinary files as well as images.
        // safeAttachmentExt excludes active content and executable extensions.
        if (!safeAttachmentExt(att.name)) continue;
        if (totalBytes + (att.size ?? 0) > INLINE_ATTACHMENT_BUDGET_BYTES) {
          client.logger?.warn(`[Transcript] ${att.name} not embedded — fallback attachment budget reached.`);
          continue;
        }
        try {
          const buffer = await getTranscriptAttachmentBuffer(att, downloadCache);
          if (!buffer) continue;
          if (totalBytes + buffer.length > INLINE_ATTACHMENT_BUDGET_BYTES) continue;
          totalBytes += buffer.length;
          const type = (att.contentType ?? 'application/octet-stream').split(';')[0].trim().toLowerCase();
          inlineFiles.set(att.id, `data:${type};base64,${buffer.toString('base64')}`);
        } catch (err) {
          client.logger?.warn(`[Transcript] Could not embed ${att.name}: ${err.message}`);
        }
      }
    }
  } catch (err) {
    client.logger?.warn(`[Transcript] Attachment embedding failed: ${err.message}`);
  }
  return inlineFiles;
}

/**
 * Attachments for a transcript and the URL each one is shown with: the stored
 * copy on the transcript host with an API key, an embedded image without one.
 */
async function transcriptAttachments(channel, client, messages = null) {
  // Both transcript variants share one history snapshot and one attachment
  // download cache. This avoids fetching every message and file twice on close.
  const downloadCache = new Map();
  const fallbackAttachmentUrls = await collectInlineImages(channel, client, messages, downloadCache);
  if (!isMskConfigured()) {
    return { attachments: [], attachmentUrls: fallbackAttachmentUrls, fallbackAttachmentUrls };
  }
  const attachments = await collectAttachments(channel, client, messages, downloadCache);
  // Hosted transcripts use permanent relative paths for uploaded files. Keep a
  // separate embedded map so an upload failure never ships broken relative links.
  const attachmentUrls = new Map(fallbackAttachmentUrls);
  for (const item of attachments) attachmentUrls.set(item.discordId, `attachments/${item.id}.${item.ext}`);
  return { attachments, attachmentUrls, fallbackAttachmentUrls };
}

/**
 * Capture a FINAL transcript right before a ticket channel is deleted.
 *
 * Closing generates a transcript snapshot, but the Delete button removes the
 * channel directly. If a ticket was reopened and then deleted WITHOUT being
 * closed again, the messages added after the reopen would never be captured.
 * This regenerates + uploads the transcript from the full message history so
 * the stored transcript reflects everything up to deletion. The upload route
 * replaces the ticket's transcript in place (same public URL).
 *
 * Only meaningful while the ticket is still open (reopened, not re-closed) — a
 * closed ticket already has a complete transcript. The caller gates on that.
 *
 * @returns {Promise<{transcriptUrl:string|null,transcriptFile:import('discord.js').AttachmentBuilder|null}>}
 */
async function captureFinalTranscript(client, channel, ticket, deleter) {
  const cfg = client.config.closeOption ?? {};
  if (!cfg.createTranscript) {
    await db.closeTicket(channel.id, deleter?.id ?? client.user.id, ticket.close_reason ?? null, null);
    return { transcriptUrl: null, transcriptFile: null, background: null };
  }

  // The history snapshot must be collected before deletion. HTML rendering,
  // attachment processing and external hosting are detached from the action.
  let messages;
  try {
    messages = await fetchAllMessages(channel);
  } catch (error) {
    client.logger.error('[Delete] Could not snapshot final transcript history:', error);
    messages = [];
  }

  ticket.closed_at = ticket.closed_at ?? Date.now();
  ticket.closed_by = ticket.closed_by ?? deleter?.id ?? null;
  ticket.close_reason = ticket.close_reason ?? null;
  await db.closeTicket(channel.id, deleter?.id ?? client.user.id, ticket.close_reason, null);

  const background = (async () => {
    try {
      const transcriptData = await transcriptAttachments(channel, client, messages);
      const transcriptHtml = await generateTranscript(
        channel, ticket, channel.guild.name,
        client.config.transcriptDesign, transcriptData.attachmentUrls,
        client.config.transcriptLang, client.config.mainColor, messages, {},
      );
      if (!transcriptHtml) return { transcriptUrl: null, transcriptFile: null };

      const fallbackHtml = isMskConfigured()
        ? await generateTranscript(
            channel, ticket, channel.guild.name, client.config.transcriptDesign,
            transcriptData.fallbackAttachmentUrls, client.config.transcriptLang,
            client.config.mainColor, messages, {},
          )
        : transcriptHtml;
      const storedHtml = fallbackHtml || transcriptHtml;
      await db.setTicketTranscript(channel.id, storedHtml);

      let transcriptUrl = null;
      if (isMskConfigured()) {
        const uploaded = await uploadTranscript({
          ticketId: ticket.id, transcriptHtml, attachments: transcriptData.attachments,
        });
        if (uploaded.success) transcriptUrl = uploaded.url;
        else client.logger.warn(`[Delete] Background transcript upload failed: ${uploaded.error}`);
      }
      return {
        transcriptUrl,
        transcriptFile: buildTranscriptFile(client, ticket, storedHtml),
      };
    } catch (error) {
      client.logger.error('[Delete] Background transcript generation failed:', error);
      return { transcriptUrl: null, transcriptFile: null };
    }
  })();

  return { transcriptUrl: null, transcriptFile: null, background };
}

// Discord API error code for a channel that no longer exists.
const UNKNOWN_CHANNEL = 10003;

/**
 * Close the DB row of a ticket whose channel is gone (deleted in Discord, or
 * while the bot was offline). No-op for unknown or already closed tickets.
 *
 * @returns {Promise<boolean>} true if a row was closed
 */
async function closeOrphanedTicket(client, channelId) {
  const ticket = await db.getTicketByChannel(channelId);
  if (!ticket || ticket.status !== 'open') return false;

  await db.closeTicket(channelId, client.user.id, client.t('messages.orphanedTicketReason'), null);
  client.autoCloseWarned?.delete(channelId);
  client.logger.info(`[Tickets] Ticket #${ticket.id} closed: its channel no longer exists.`);
  return true;
}

/**
 * Fetch a ticket's channel for the background loops. If Discord says the channel
 * does not exist, the ticket is closed as orphaned; any other failure (network,
 * rate limit) is treated as transient and leaves the ticket alone.
 *
 * @returns {Promise<import('discord.js').TextChannel|null>}
 */
async function fetchTicketChannel(client, channelId) {
  try {
    return await client.channels.fetch(channelId);
  } catch (err) {
    if (err?.code === UNKNOWN_CHANNEL) await closeOrphanedTicket(client, channelId);
    return null;
  }
}

// Discord's per-file limit for bot uploads to non-boosted destinations is 10 MB.
const MAX_TRANSCRIPT_FILE_BYTES = 9 * 1024 * 1024;

/** The transcript as an .html attachment, or null if it is too large for Discord. */
function buildTranscriptFile(client, ticket, transcriptHtml) {
  const htmlBytes = Buffer.byteLength(transcriptHtml, 'utf-8');
  if (htmlBytes > MAX_TRANSCRIPT_FILE_BYTES) {
    client.logger.warn(`[Transcript] Ticket #${ticket.id}: transcript too large to attach (${htmlBytes} bytes) — kept in the database only.`);
    return null;
  }
  return new AttachmentBuilder(Buffer.from(transcriptHtml, 'utf-8'), { name: `transcript-${ticket.id}.html` });
}

/**
 * Apply a permission change to every non-staff participant of a ticket: the
 * creator plus anyone given a member overwrite with /add.
 *
 * Staff members who were /add-ed are skipped on purpose: a member overwrite
 * takes precedence over role overwrites, so denying them here would lock them
 * out of a ticket their staff role should keep showing them.
 *
 * @param {object} client
 * @param {import('discord.js').TextChannel} channel
 * @param {object} ticket  ticket row (creator_id, type)
 * @param {object} perms   e.g. { ViewChannel: false, SendMessages: false }
 */
async function editParticipantAccess(client, channel, ticket, perms, { strict = false } = {}) {
  const ids = new Set([ticket.creator_id]);
  for (const overwrite of channel.permissionOverwrites.cache.values()) {
    if (overwrite.type === OverwriteType.Member && overwrite.id !== client.user.id) ids.add(overwrite.id);
  }

  const ticketType = client.ticketTypeOf(ticket);
  const participantIds = [...ids];
  const snapshots = strict ? participantIds.map(id => captureOverwrite(channel, id)) : [];

  // Resolve member roles in parallel, then apply independent overwrites in
  // parallel. A ticket with several added participants must not spend one REST
  // timeout per person while the slash interaction remains pending.
  const members = await Promise.all(participantIds.map(async id => {
    if (id === ticket.creator_id) return null;
    return channel.guild.members.cache?.get(id)
      ?? await channel.guild.members.fetch(id).catch(() => null);
  }));
  const privilegedIds = new Set([client.ownerUserId, ...(client.adminUserIds ?? [])].filter(Boolean));
  const targets = participantIds.filter((id, index) => {
    if (id === ticket.creator_id) return true;
    if (privilegedIds.has(id)) return false;
    const member = members[index];
    if (!member) return true;
    return !client.isStaff(member, ticketType) &&
      !client.isSupervisor?.(member) &&
      !client.isAdminUser?.(member);
  });

  const participantPerms = { ...perms };
  if (Object.prototype.hasOwnProperty.call(perms, 'SendMessages')) {
    participantPerms.SendMessagesInThreads = perms.SendMessages;
  }
  const results = await Promise.allSettled(targets.map(id =>
    channel.permissionOverwrites.edit(id, participantPerms)
  ));
  const failures = results
    .map((result, index) => ({ result, id: targets[index] }))
    .filter(item => item.result.status === 'rejected');

  for (const { result, id } of failures) {
    client.logger.warn(`[Tickets] Permission edit for ${id} failed: ${result.reason?.message ?? result.reason}`);
  }
  if (strict && failures.length > 0) {
    await restoreOverwrites(channel, snapshots);
    throw new Error(`No se pudieron actualizar los permisos de los participantes: ${failures[0].result.reason?.message ?? failures[0].result.reason}`);
  }
  return snapshots;
}

/**
 * MSK-style participant actions: one direct permission overwrite per selected
 * member. Café Soporte adds ticket-state and privilege checks for its role model.
 */
async function addTicketParticipant(client, channel, ticket, userId, actor = null) {
  if (!channel || !userId) throw new Error('No se pudo identificar el canal o participante.');

  // Keep MSK's direct action semantics: a selected user gets one member
  // overwrite immediately. Do not route this through the lifecycle guard;
  // participant changes must not get stuck behind close/reopen or each other.
  const fresh = await db.getTicketByChannel(channel.id);
  if (!fresh || fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
  if (actor && !(await client.isStaffIn(actor, channel.id, fresh))) throw new Error(client.t('messages.onlyStaff'));
  if (userId === fresh.creator_id) throw new Error('El creador ya tiene acceso al ticket.');

  await channel.permissionOverwrites.edit(userId, {
    ViewChannel: true,
    SendMessages: !fresh.locked,
    ReadMessageHistory: true,
  });

  // The opening form remains immutable; a public activity embed records the access change.
  void sendTicketEventLog(client, channel, fresh, 'participant_added', actor?.id, { Participante: `<@${userId}>` });
  await sendTicketActionNotice(client, channel, 'Participante añadido', `${actor ? `<@${actor.id}>` : 'El equipo'} añadió a <@${userId}> a este ticket.`);
  return fresh;
}

async function removeTicketParticipant(client, channel, ticket, userId, actor = null) {
  if (!channel || !userId) throw new Error('No se pudo identificar el canal o participante.');

  // Match MSK: removing a participant is a direct deletion of that member
  // overwrite. No action queue/lock is involved.
  const fresh = await db.getTicketByChannel(channel.id);
  if (!fresh || fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
  if (actor && !(await client.isStaffIn(actor, channel.id, fresh))) throw new Error(client.t('messages.onlyStaff'));
  if (userId === fresh.creator_id) throw new Error(client.t('messages.cannotRemoveCreator'));
  if (userId === fresh.claimed_by) throw new Error('Transfiere o libera el ticket antes de retirar al encargado.');

  const overwrite = channel.permissionOverwrites.cache.get(userId);
  if (!overwrite || overwrite.type !== OverwriteType.Member) {
    throw new Error('Esa persona no tiene acceso añadido directamente a este ticket.');
  }
  const member = channel.guild.members.cache?.get(userId)
    ?? await channel.guild.members.fetch(userId).catch(() => null);
  if (userId === client.ownerUserId || client.adminUserIds?.has(userId) ||
      (member && (client.isSupervisor?.(member) || client.isAdminUser?.(member)))) {
    throw new Error('No puedes retirar el acceso de un administrador o supervisor.');
  }

  await channel.permissionOverwrites.delete(userId);

  // Removing access changes channel permissions; a public notice confirms the result.
  void sendTicketEventLog(client, channel, fresh, 'participant_removed', actor?.id, { Participante: `<@${userId}>` });
  await sendTicketActionNotice(client, channel, 'Participante retirado', `${actor ? `<@${actor.id}>` : 'El equipo'} retiró el acceso de <@${userId}> a este ticket.`);
  return fresh;
}

function buildRatingRow(ticketId) {
  return new ActionRowBuilder().addComponents(
    [1, 2, 3, 4, 5].map(n =>
      new ButtonBuilder()
        // Encode the ticket id directly so the handler never has to parse it out
        // of a (translatable) embed description.
        .setCustomId(`tb_rate:${n}:${ticketId}`)
        .setLabel(String(n))
        .setStyle(ButtonStyle.Secondary)
    )
  );
}

function sanitizeName(name) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 20) || 'user';
}

function getEffectiveStaffRoles(ticketType, cfg) {
  return (ticketType?.staffRoles?.length > 0)
    ? ticketType.staffRoles
    : (cfg.rolesWhoHaveAccessToTheTickets ?? []);
}

/**
 * Capture and restore the explicit overwrites touched by a claim transition.
 * If Discord or SQLite rejects the transition, the previous access state is
 * restored instead of leaving a half-claimed ticket.
 */
function captureOverwrite(channel, id) {
  const current = channel.permissionOverwrites.cache.get(id);
  return current
    ? { id, allow: current.allow.toArray(), deny: current.deny.toArray() }
    : { id, allow: null, deny: null };
}

/** Find staff members with explicit member overwrites that could bypass role denies. */
async function getStaffMemberOverwriteIds(client, channel, ticket) {
  const type = client.ticketTypeOf(ticket);
  const candidates = [...channel.permissionOverwrites.cache.values()].filter(overwrite =>
    overwrite.type === OverwriteType.Member &&
    ![ticket.creator_id, client.user.id, client.ownerUserId].includes(overwrite.id)
    // Claimed tickets are private to the assignee, supervisors and admins.
    // Explicit ViewChannel overwrites must not let another staff member bypass
    // the role-level deny applied during claim.
  );
  const members = await Promise.all(candidates.map(overwrite =>
    Promise.resolve(channel.guild.members.cache?.get(overwrite.id)
      ?? channel.guild.members.fetch(overwrite.id).catch(() => null))
  ));
  return candidates.filter((overwrite, index) => {
    const member = members[index];
    return member && !client.isSupervisor?.(member) &&
      !client.isAdminUser?.(member) && client.isStaff(member, type);
  }).map(overwrite => overwrite.id);
}

async function getPrivilegedMemberIds(client, guild, excludedIds = []) {
  const excluded = new Set(excludedIds.filter(Boolean));
  const configured = [...new Set([client.ownerUserId, ...(client.adminUserIds ?? [])]
    .filter(id => id && !excluded.has(id)))];
  const members = await Promise.all(configured.map(id =>
    Promise.resolve(guild.members.cache?.get(id) ?? guild.members.fetch(id).catch(() => null))
  ));
  return configured.filter((id, index) => Boolean(members[index]));
}

async function getSupervisorMemberIds(client, channel) {
  const candidates = [...channel.permissionOverwrites.cache.values()]
    .filter(overwrite => overwrite.type === OverwriteType.Member && overwrite.id !== client.user.id);
  const members = await Promise.all(candidates.map(overwrite =>
    Promise.resolve(channel.guild.members.cache?.get(overwrite.id)
      ?? channel.guild.members.fetch(overwrite.id).catch(() => null))
  ));
  return candidates.filter((overwrite, index) =>
    members[index] && client.isSupervisor?.(members[index])
  ).map(overwrite => overwrite.id);
}

async function grantSupervisorRoleAccess(client, channel) {
  for (const roleId of client.supervisorRoleIds ?? []) {
    if (!channel.guild.roles.cache.has(roleId)) continue;
    await channel.permissionOverwrites.edit(roleId, {
      ViewChannel: true, ReadMessageHistory: true, SendMessages: true,
      SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true,
    });
  }
}

async function reconcileClosedTicketAccess(client, channel, ticket) {
  if (!channel || !ticket || ticket.status !== 'closed') return false;
  const supervisorMemberIds = await getSupervisorMemberIds(client, channel);
  const privilegedMemberIds = await getPrivilegedMemberIds(client, channel.guild, [ticket.creator_id]);
  await grantSupervisorRoleAccess(client, channel);
  await grantPrivilegedMemberAccess(channel, [...supervisorMemberIds, ...privilegedMemberIds]);
  return true;
}

async function grantPrivilegedMemberAccess(channel, ids) {
  for (const id of ids) {
    await channel.permissionOverwrites.edit(id, {
      ViewChannel: true, ReadMessageHistory: true, SendMessages: true,
      SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true,
    });
  }
}

async function restoreOverwrites(channel, snapshots) {
  // Roll back independent overwrites concurrently. A sequential rollback could
  // take N × the Discord REST timeout when one permission edit fails and leave
  // the interaction waiting much longer than necessary.
  const operations = [...snapshots].reverse().map(snapshot => () => {
    if (snapshot.allow === null) {
      return channel.permissionOverwrites.delete(snapshot.id);
    }
    return channel.permissionOverwrites.edit(snapshot.id, {
      allow: snapshot.allow,
      deny: snapshot.deny,
    });
  });
  await Promise.allSettled(operations.map(operation => operation()));
}

/**
 * Apply the private, claimed-ticket access policy:
 * - ordinary staff roles lose channel visibility;
 * - the assigned staff member receives an explicit member overwrite;
 * - creator permissions are untouched.
 */
async function applyClaimPermissions(client, channel, ticket, staffId) {
  const roleIds = getEffectiveStaffRoles(client.ticketTypeOf(ticket), client.config)
    .filter(id => channel.guild.roles.cache.has(id) && !client.supervisorRoleIds?.has(id));
  const supervisorRoleIds = [...(client.supervisorRoleIds ?? [])].filter(id => channel.guild.roles.cache.has(id));
  const [staffMemberIds, supervisorMemberIds, privilegedMemberIds] = await Promise.all([
    getStaffMemberOverwriteIds(client, channel, ticket),
    getSupervisorMemberIds(client, channel),
    getPrivilegedMemberIds(client, channel.guild, [ticket.creator_id]),
  ]);
  const ids = [...new Set([...roleIds, ...supervisorRoleIds, ...supervisorMemberIds, ...privilegedMemberIds, ...staffMemberIds, staffId])];
  const snapshots = ids.map(id => captureOverwrite(channel, id));

  try {
    const operations = [
      ...roleIds.map(roleId => () => channel.permissionOverwrites.edit(roleId, {
        ViewChannel: false,
        SendMessages: false,
        SendMessagesInThreads: false,
        CreatePublicThreads: false,
        CreatePrivateThreads: false,
      })),
      ...staffMemberIds.filter(memberId => memberId !== staffId).map(memberId => () =>
        channel.permissionOverwrites.edit(memberId, {
          ViewChannel: false,
          SendMessages: false,
          SendMessagesInThreads: false,
        })
      ),
      ...supervisorRoleIds.map(roleId => () => channel.permissionOverwrites.edit(roleId, {
        ViewChannel: true, ReadMessageHistory: true, SendMessages: true,
        SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true,
      })),
      ...supervisorMemberIds.map(memberId => () => channel.permissionOverwrites.edit(memberId, {
        ViewChannel: true, ReadMessageHistory: true, SendMessages: true,
        SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true,
      })),
      ...privilegedMemberIds.map(memberId => () => channel.permissionOverwrites.edit(memberId, {
        ViewChannel: true, ReadMessageHistory: true, SendMessages: true,
        SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true,
      })),
    ];
    if (client.ownerUserId && client.ownerUserId !== staffId) {
      operations.push(() => channel.permissionOverwrites.edit(client.ownerUserId, {
        ViewChannel: true,
        SendMessages: true,
        SendMessagesInThreads: true,
        ReadMessageHistory: true,
        AttachFiles: true,
        EmbedLinks: true,
      }));
    }
    operations.push(() => channel.permissionOverwrites.edit(staffId, {
      ViewChannel: true,
      SendMessages: true,
      SendMessagesInThreads: true,
      ReadMessageHistory: true,
      AttachFiles: true,
      EmbedLinks: true,
    }));
    // These overwrites target independent role/member IDs. Submit them together
    // to avoid a long serial chain while retaining rollback on any failed edit.
    const results = await Promise.allSettled(operations.map(operation => operation()));
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  } catch (error) {
    await restoreOverwrites(channel, snapshots);
    throw new Error(`No se pudieron aplicar los permisos de reclamación: ${error.message}`);
  }

  return snapshots;
}

/** Restore staff visibility as read-only and remove the assignee exception. */
async function applyUnclaimPermissions(client, channel, ticket) {
  const roleIds = getEffectiveStaffRoles(client.ticketTypeOf(ticket), client.config)
    .filter(id => channel.guild.roles.cache.has(id) && !client.supervisorRoleIds?.has(id));
  const staffMemberIds = await getStaffMemberOverwriteIds(client, channel, ticket);
  const supervisorRoleIds = [...(client.supervisorRoleIds ?? [])].filter(id => channel.guild.roles.cache.has(id));
  const supervisorMemberIds = await getSupervisorMemberIds(client, channel);
  const privilegedMemberIds = await getPrivilegedMemberIds(client, channel.guild, [ticket.creator_id]);
  const ids = [...new Set([...roleIds, ...supervisorRoleIds, ...supervisorMemberIds, ...privilegedMemberIds, ...staffMemberIds, ticket.claimed_by].filter(Boolean))];
  const snapshots = ids.map(id => captureOverwrite(channel, id));

  try {
    // All overwrites are independent. Applying them concurrently avoids a
    // long serial REST chain that can leave the interaction showing
    // "thinking" and delay the next claim on the same ticket.
    const memberAccessIds = [...new Set([...supervisorMemberIds, ...privilegedMemberIds])]
      .filter(id => id && id !== ticket.creator_id);
    const operations = [
      ...roleIds.map(roleId => () => channel.permissionOverwrites.edit(roleId, {
        ViewChannel: true,
        SendMessages: false,
        SendMessagesInThreads: false,
        ReadMessageHistory: true,
      })),
      ...staffMemberIds.map(memberId => () => channel.permissionOverwrites.cache.has(memberId)
        ? channel.permissionOverwrites.delete(memberId)
        : Promise.resolve()),
    ];

    if (ticket.claimed_by && ticket.claimed_by !== ticket.creator_id &&
        !staffMemberIds.includes(ticket.claimed_by)) {
      operations.push(() => channel.permissionOverwrites.cache.has(ticket.claimed_by)
        ? channel.permissionOverwrites.delete(ticket.claimed_by)
        : Promise.resolve());
    }

    operations.push(
      ...supervisorRoleIds.map(roleId => () => channel.permissionOverwrites.edit(roleId, {
        ViewChannel: true, ReadMessageHistory: true, SendMessages: true,
        SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true,
      })),
      ...memberAccessIds.map(memberId => () => channel.permissionOverwrites.edit(memberId, {
        ViewChannel: true, ReadMessageHistory: true, SendMessages: true,
        SendMessagesInThreads: true, AttachFiles: true, EmbedLinks: true,
      })),
    );

    const results = await Promise.allSettled(operations.map(operation => operation()));
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  } catch (error) {
    await restoreOverwrites(channel, snapshots);
    throw new Error(`No se pudieron restaurar los permisos del ticket: ${error.message}`);
  }

  return snapshots;
}

/**
 * Transfer a claimed ticket without briefly exposing it to the whole staff team.
 * Channel permissions are changed first; SQLite is updated only after Discord
 * accepts every overwrite. A failed transition restores the previous overwrites.
 */
async function performTransfer(client, channel, ticket, newStaffId, actorId = null) {
  // Transfer is a permission mutation, not a queued ticket action. Use the same
  // immediate guard as add/remove/lock so it cannot interleave with close/reopen.
  return withTicketPermissionTransition(channel?.id ?? ticket?.channel_id, 'transfer', () =>
    performTransferUnlocked(client, channel, ticket, newStaffId, actorId)
  );
}

async function performTransferUnlocked(client, channel, ticket, newStaffId, actorId = null) {
  if (!channel) throw new Error('No se pudo obtener el canal del ticket.');

  const fresh = await db.getTicketByChannel(channel.id);
  if (!fresh || fresh.status !== 'open' || !fresh.claimed_by) {
    throw new Error('Solo se puede transferir un ticket abierto y reclamado.');
  }

  if (actorId) {
    const actor = channel.guild.members.cache?.get(actorId)
      ?? await channel.guild.members.fetch(actorId).catch(() => null);
    if (!actor || !(await client.isStaffIn(actor, channel.id, fresh))) {
      throw new Error(client.t('messages.onlyStaff'));
    }
  }
  if (!newStaffId || fresh.claimed_by === newStaffId) {
    throw new Error('Ese miembro ya es el encargado o no es válido.');
  }

  const targetMember = channel.guild.members.cache?.get(newStaffId)
    ?? await channel.guild.members.fetch(newStaffId).catch(() => null);
  if (!targetMember || !client.isStaff(targetMember, client.ticketTypeOf(fresh))) {
    throw new Error('El miembro seleccionado no pertenece al equipo autorizado para este tipo de ticket.');
  }

  // Reuse the same permission transitions as claim/unclaim instead of a
  // separate transfer-only overwrite algorithm. This preserves Café Soporte's
  // private claimed-ticket policy while keeping the state change single-step.
  const unclaimSnapshots = await applyUnclaimPermissions(client, channel, fresh);
  const rollbackSnapshots = [
    ...unclaimSnapshots,
    captureOverwrite(channel, newStaffId),
  ];

  try {
    await applyClaimPermissions(
      client,
      channel,
      { ...fresh, claimed_by: null },
      newStaffId,
    );
    await db.claimTicket(fresh.channel_id, newStaffId);
  } catch (error) {
    await restoreOverwrites(channel, rollbackSnapshots);
    throw new Error(`No se pudo transferir el ticket: ${error.message}`);
  }

  const updated = { ...fresh, claimed_by: newStaffId };
  // Permissions and SQLite are committed above. Topic and summary are secondary
  // presentation work and run independently so transfer responds promptly.
  scheduleTicketPresentation(client, channel.id, 'Transfer', [
    () => updateChannelTopic(channel, updated, { claimedBy: newStaffId }, client),
  ]);
  void sendTicketEventLog(client, channel, updated, 'transferred', actorId, { 'Responsable anterior': `<@${fresh.claimed_by}>`, 'Nuevo responsable': `<@${newStaffId}>` });
  await sendTicketActionNotice(client, channel, 'Ticket transferido', `${actorId ? `<@${actorId}>` : 'El equipo'} transfirió la atención de <@${fresh.claimed_by}> a <@${newStaffId}>. El nuevo responsable ya puede continuar con la solicitud.`);
  return updated;
}

/**
 * Claim a ticket only after Discord access has been restricted successfully.
 * SQLite is updated last; any failure restores the previous channel overwrites.
 */
/**
 * Shared claim operation for the action menu and slash command.
 * It re-reads authoritative state, validates the actor, applies Café Soporte's
 * private-ticket access policy, and commits SQLite with permission rollback.
 * Only topic, category and message presentation updates run after the commit.
 */
async function performClaim(client, channel, ticket, staffId, mainMessage = null) {
  return withTicketPermissionTransition(channel?.id ?? ticket?.channel_id, 'claim', () =>
    performClaimUnlocked(client, channel, ticket, staffId, mainMessage)
  );
}

async function performClaimUnlocked(client, channel, ticket, staffId, mainMessage = null) {
  const channelId = channel?.id ?? ticket?.channel_id;
  if (!channelId) throw new Error(client.t('messages.notATicket'));
  const fresh = await db.getTicketByChannel(channelId);
  if (!fresh) throw new Error(client.t('messages.notATicket'));
  if (fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
  if (fresh.claimed_by) {
    throw new Error(client.t('messages.ticketAlreadyClaimed', { user: `<@${fresh.claimed_by}>` }));
  }
  if (channel) {
    const member = channel.guild.members.cache?.get(staffId)
      ?? await channel.guild.members.fetch(staffId).catch(() => null);
    if (!member || !(await client.isStaffIn(member, channel.id, fresh))) {
      throw new Error(client.t('messages.onlyStaff'));
    }
  }

  // Apply the private claimed-ticket policy before committing the assignee.
  // Every staff role/member except the selected assignee loses channel access.
  // If SQLite fails, restore the exact pre-claim overwrites.
  const permissionSnapshots = channel
    ? await applyClaimPermissions(client, channel, fresh, staffId)
    : [];
  try {
    await db.claimTicket(fresh.channel_id, staffId);
  } catch (error) {
    if (channel) await restoreOverwrites(channel, permissionSnapshots);
    throw error;
  }
  const updated = { ...fresh, claimed_by: staffId };

  if (channel) {
    void updateChannelTopic(channel, updated, { claimedBy: staffId }, client);
    void refreshTicketMessage(channel, true, updated, { claimedBy: staffId }, client, mainMessage);
    const categoryId = client.config.claimOption?.categoryWhenClaimed;
    if (categoryId) {
      await channel.setParent(categoryId, { lockPermissions: false }).catch(error => {
        client.logger?.warn?.(`[Claim] Could not move ticket to claimed category: ${error.message}`);
      });
    }
  }
  void sendTicketEventLog(client, channel, updated, 'claimed', staffId);
  if (channel) await sendTicketActionNotice(client, channel, 'Ticket reclamado', `<@${staffId}> se ha hecho cargo de este ticket. Puedes continuar escribiendo aquí; el equipo ya está atendiendo tu solicitud.`);
  return updated;
}

/** Shared release operation for the action menu and slash command. */
async function performUnclaim(client, channel, ticket, actorId = null, mainMessage = null) {
  return withTicketPermissionTransition(channel?.id ?? ticket?.channel_id, 'unclaim', () =>
    performUnclaimUnlocked(client, channel, ticket, actorId, mainMessage)
  );
}

async function performUnclaimUnlocked(client, channel, ticket, actorId = null, mainMessage = null) {
  const channelId = channel?.id ?? ticket?.channel_id;
  if (!channelId) throw new Error(client.t('messages.notATicket'));
  const fresh = await db.getTicketByChannel(channelId);
  if (!fresh) throw new Error(client.t('messages.notATicket'));
  if (fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
  if (!fresh.claimed_by) throw new Error(client.t('messages.notClaimed'));
  if (channel && actorId) {
    const member = channel.guild.members.cache?.get(actorId)
      ?? await channel.guild.members.fetch(actorId).catch(() => null);
    if (!member || !(await client.isStaffIn(member, channel.id, fresh))) {
      throw new Error(client.t('messages.onlyStaff'));
    }
  }

  // Restore team visibility and remove the former assignee exception
  // before committing the release. Roll permissions back if SQLite fails.
  const permissionSnapshots = channel
    ? await applyUnclaimPermissions(client, channel, fresh)
    : [];
  try {
    await db.unclaimTicket(fresh.channel_id);
  } catch (error) {
    if (channel) await restoreOverwrites(channel, permissionSnapshots);
    throw error;
  }
  const updated = { ...fresh, claimed_by: null };

  if (channel) {
    void updateChannelTopic(channel, updated, { claimedBy: null }, client);
    void refreshTicketMessage(channel, false, updated, { claimedBy: null }, client, mainMessage);
  }
  void sendTicketEventLog(client, channel, updated, 'unclaimed', actorId);
  if (channel) await sendTicketActionNotice(client, channel, 'Ticket liberado', `${actorId ? `<@${actorId}>` : 'El responsable'} ha liberado este ticket. Vuelve a estar disponible para que otro miembro autorizado del equipo lo atienda.`);
  return updated;
}

/**
 * Shared priority action used by the slash command and ticket action menu.
 * The database write is authoritative; only channel name/topic are updated
 * in the background. The opening embed remains immutable.
 */
async function performPriorityChange(client, channel, ticket, priority, actor = null, mainMessage = null) {
  if (!channel) throw new Error('No se pudo obtener el canal del ticket.');
  if (!VALID_PRIORITIES.has(priority)) throw new Error('La prioridad seleccionada no es válida.');
  const fresh = await db.getTicketByChannel(channel.id);
  if (!fresh || fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
  if (actor && !(await client.isStaffIn(actor, channel.id, fresh))) {
    throw new Error(client.t('messages.onlyStaff'));
  }
  if (fresh.priority === priority) {
    throw new Error(client.t('messages.priorityAlreadySet', { priority: client.t(`priorities.${priority}`) }));
  }
  await db.setPriority(channel.id, priority);
  const updated = { ...fresh, priority };
  // Database is authoritative. Channel name/topic are presentation updates;
  // the immutable opening embed is deliberately not edited for priority changes.
  await scheduleTicketPresentation(client, channel.id, 'Priority', [
    () => typeof channel.setName === 'function'
      ? channel.setName(withPriorityChannelName(channel.name, priority))
      : Promise.resolve(),
    () => updateChannelTopic(channel, updated, { priority, claimedBy: fresh.claimed_by ?? null }, client),
  ]);
  void sendTicketEventLog(client, channel, updated, 'priority', actor?.id, { 'Prioridad anterior': fresh.priority, 'Nueva prioridad': priority });
  await sendTicketActionNotice(client, channel, 'Prioridad actualizada', `${actor ? `<@${actor.id}>` : 'El equipo'} cambió la prioridad de **${client.t(`priorities.${fresh.priority}`)}** a **${client.t(`priorities.${priority}`)}**.`);
  return updated;
}

/**
 * Shared lock/unlock action for slash commands and the ticket action menu.
 * Permission changes are strict and rolled back if SQLite cannot commit.
 */
async function performLockChange(client, channel, ticket, shouldLock, actor = null, mainMessage = null) {
  return withTicketPermissionTransition(channel?.id, shouldLock ? 'lock' : 'unlock', () =>
    performLockChangeUnlocked(client, channel, ticket, shouldLock, actor, mainMessage)
  );
}

async function performLockChangeUnlocked(client, channel, ticket, shouldLock, actor = null, mainMessage = null) {
  if (!channel) throw new Error('No se pudo obtener el canal del ticket.');

  // Lock and unlock share the same short-lived permission-transition guard
  // as claim, release, transfer and participant changes. It rejects overlapping
  // permission mutations immediately instead of queueing interactions.
  const fresh = await db.getTicketByChannel(channel.id);
  if (!fresh || fresh.status !== 'open') throw new Error(client.t('messages.ticketAlreadyClosed'));
  if (actor && !(await client.isStaffIn(actor, channel.id, fresh))) {
    throw new Error(client.t('messages.onlyStaff'));
  }
  if (Boolean(fresh.locked) === Boolean(shouldLock)) {
    throw new Error(shouldLock ? client.t('messages.alreadyLocked') : client.t('messages.notLocked'));
  }

  const snapshots = await editParticipantAccess(
    client, channel, fresh, { SendMessages: !shouldLock }, { strict: true }
  );
  try {
    if (shouldLock) await db.lockTicket(channel.id);
    else await db.unlockTicket(channel.id);
  } catch (error) {
    await restoreOverwrites(channel, snapshots);
    throw error;
  }

  const updated = { ...fresh, locked: shouldLock ? 1 : 0 };
  // Permission and SQLite changes are critical; only the action-menu controls need refreshing.
  scheduleTicketPresentation(client, channel.id, shouldLock ? 'Lock' : 'Unlock', [
    () => refreshTicketMessage(channel, Boolean(fresh.claimed_by), updated, { locked: updated.locked }, client, mainMessage),
  ]);
  void sendTicketEventLog(client, channel, updated, shouldLock ? 'locked' : 'unlocked', actor?.id);
  return updated;
}

module.exports = {
  collectInlineImages,
  resolveAttachmentBudget,
  openTicket,
  getOpenRefusal,
  getTypeAccessRefusal,
  refusalText,
  performClose,
  performReopen,
  performMove,
  performClaim,
  performUnclaim,
  performPriorityChange,
  performLockChange,
  captureFinalTranscript,
  buildTranscriptFile,
  waitForPendingCloses,
  closeOrphanedTicket,
  fetchTicketChannel,
  editParticipantAccess,
  addTicketParticipant,
  removeTicketParticipant,
  restoreOverwrites,
  buildTicketButtons,
  buildClosedButtons,
  buildTicketMessageComponents,
  sendTicketActionNotice,
  withPriorityChannelName,
  buildClosedChannelName,
  buildReopenedChannelName,
  replaceTicketTypeInChannelName,
  priorityEmoji,
  buildTicketBanner,
  removeStandaloneTicketBanners,
  buildTicketSummaryFields,
  buildClosedTicketFields,
  buildReopenedTicketFields,
  refreshTicketMessage,
  findTicketMainMessage,
  findTicketAuxiliaryMessages,
  updateChannelTopic,
  getEffectiveStaffRoles,
  applyClaimPermissions,
  applyUnclaimPermissions,
  reconcileClosedTicketAccess,
  performTransfer,
  withTicketActionLock,
  withTicketPermissionTransition,
  scheduleTicketPresentation,
  shouldSendRatingRequest,
};
