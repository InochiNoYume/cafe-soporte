const fs = require('fs');
const path = require('path');

// Defaults are shipped in the repository; runtime configuration comes from env.
const EXAMPLE_PATH = path.resolve(__dirname, '../config/config.example.jsonc');

/**
 * Strips single-line (//) and multi-line (/* ... *\/) comments from a JSONC
 * string, then removes trailing commas before } and ] so the result is valid
 * JSON that JSON.parse() can consume.
 *
 * Handles edge-cases:
 *  - Preserves content inside strings (including "https://..." URLs)
 *  - Handles escaped quotes (\")
 *  - Removes trailing commas left by the last item in objects/arrays
 *
 * IMPORTANT — position-preserving: comments and trailing commas are replaced
 * with blanks (spaces), never deleted, and newlines inside block comments are
 * kept. The returned string therefore has the EXACT same length and line layout
 * as the source file, so a JSON.parse() error offset maps 1:1 to the line/column
 * the user actually sees in config.jsonc (see describeParseError()).
 *
 * @param {string} text  Raw JSONC source
 * @returns {string}     Valid JSON string (same length/lines as input)
 */
function stripJsonComments(text) {
  let result   = '';
  let i        = 0;
  let inString = false;

  while (i < text.length) {
    const ch = text[i];

    // ── Inside a string literal ─────────────────────────────────────────────
    if (inString) {
      if (ch === '\\') {
        // Escaped character — copy both chars and skip
        result += ch + (text[i + 1] ?? '');
        i += 2;
        continue;
      }
      if (ch === '"') inString = false;
      result += ch;
      i++;
      continue;
    }

    // ── Start of a string literal ───────────────────────────────────────────
    if (ch === '"') {
      inString = true;
      result += ch;
      i++;
      continue;
    }

    // ── Single-line comment (//) — blank out, keep length, stop at newline ───
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') {
        result += ' ';
        i++;
      }
      continue;
    }

    // ── Multi-line comment (/* ... */) — blank out, preserve newlines/length ─
    if (ch === '/' && text[i + 1] === '*') {
      result += '  ';
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        result += text[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < text.length) {   // consume the closing */
        result += '  ';
        i += 2;
      }
      continue;
    }

    result += ch;
    i++;
  }

  // ── Neutralize trailing commas before } or ] ───────────────────────────────
  // e.g.  { "a": 1, }  →  { "a": 1  }   (comma → space, so positions stay aligned)
  //        [ "x",  ]   →  [ "x"   ]
  result = result.replace(/,(\s*[}\]])/g, ' $1');

  return result;
}

/**
 * Build a human-friendly, multi-line description of a JSON.parse() failure,
 * pointing at the exact line/column in the source with a caret (^).
 *
 * @param {string} source  The (position-preserving) stripped JSON string
 * @param {Error}  err     The error thrown by JSON.parse
 * @returns {string[]}     Lines ready to print
 */
function describeParseError(source, err) {
  const match = /at position (\d+)/i.exec(err.message);
  if (!match) {
    // Position not available — fall back to the raw engine message.
    return [`[Config] Failed to parse config.jsonc: ${err.message}`];
  }

  const pos    = Math.min(Number(match[1]), source.length - 1);
  const before = source.slice(0, pos);
  const line   = before.split('\n').length;
  const col    = pos - before.lastIndexOf('\n');   // 1-based column

  const lines  = source.split('\n');
  const gutter = n => `  ${String(n).padStart(4)} │ `;
  const out    = [];

  out.push(`[Config] Syntax error in config.jsonc at line ${line}, column ${col}.`);
  out.push('');
  if (line > 1)            out.push(gutter(line - 1) + lines[line - 2]);
  out.push(gutter(line) + (lines[line - 1] ?? ''));
  out.push(' '.repeat(gutter(line).length + col - 1) + '^');
  if (line < lines.length) out.push(gutter(line + 1) + lines[line]);

  return out;
}

/**
 * Load and parse the JSONC config file.
 * If config.jsonc does not exist it is created from config.example.jsonc and
 * returned as-is; the caller sorts the placeholders it contains via
 * inspectConfig() and boots with the ticket flow closed.
 * @returns {object}
 */
function parseEnvIdList(value) {
  if (value === undefined || value === null) return null;
  const raw = String(value).trim();
  if (!raw) return [];
  return raw.split(',').map(id => id.trim()).filter(Boolean);
}

/**
 * Keep non-sensitive presentation/behaviour settings in config.jsonc, while
 * allowing every Discord snowflake to be supplied privately through .env or
 * the hosting panel's environment variables.
 *
 * Per-ticket-type variables use the stable codeName, e.g.
 * TICKET_TYPE_SUPPORT_CATEGORY_ID and TICKET_TYPE_SUPPORT_STAFF_ROLE_IDS.
 */
function applyEnvironmentOverrides(config, env = process.env) {
  const scalar = [
    ['OPEN_TICKET_CHANNEL_ID', config, 'openTicketChannelId'],
    ['ATTRIBUTION_CHANNEL_ID', config, 'attributionChannelId'],
    ['TICKETS_CATEGORY_ID', config, 'ticketCategoryId'],
    ['LOGS_CHANNEL_ID', config, 'logsChannelId'],
    ['RATINGS_CHANNEL_ID', config.ratingSystem || (config.ratingSystem = {}), 'ratingsChannelId'],
    ['STAFF_APPLICATION_CHANNEL_ID', config.staffApplication || (config.staffApplication = {}), 'channelId'],
    ['STAFF_APPLICATION_FORM_URL', config.staffApplication || (config.staffApplication = {}), 'formUrl'],
    ['STAFF_APPLICATION_REVIEW_CHANNEL_ID', config.staffApplication || (config.staffApplication = {}), 'reviewChannelId'],
  ];
  for (const [key, target, property] of scalar) {
    // Blank entries in .env.example mean "not configured", not "erase the
    // value already present in config.jsonc". Use a non-empty ID to override.
    const value = env[key];
    if (value !== undefined && String(value).trim() !== '') {
      target[property] = String(value).trim();
    }
  }

  const imageUrls = [
    ['CAFE_PANEL_BANNER_URL', config.panel?.banner || (config.panel = { ...(config.panel || {}), banner: {} }).banner, 'url'],
    ['CAFE_TICKET_OPEN_BANNER_URL', config.ticketBanners?.open || (config.ticketBanners = { ...(config.ticketBanners || {}), open: {} }).open, 'url'],
    ['CAFE_TICKET_CLOSED_BANNER_URL', config.ticketBanners?.closed || (config.ticketBanners = { ...(config.ticketBanners || {}), closed: {} }).closed, 'url'],
  ];
  for (const [key, target, property] of imageUrls) {
    const raw = env[key];
    if (raw === undefined || String(raw).trim() === '') continue;
    const value = String(raw).trim();
    let parsed;
    try { parsed = new URL(value); } catch { throw new Error(`${key} debe ser un enlace HTTPS válido a una imagen pública.`); }
    if (parsed.protocol !== 'https:' || !/\.(?:png|jpe?g|gif|webp)(?:$|[?#])/i.test(parsed.pathname + parsed.search + parsed.hash)) {
      throw new Error(`${key} debe ser un enlace HTTPS directo a una imagen PNG, JPG, GIF o WEBP.`);
    }
    target[property] = value;
    target.enabled = true;
  }

  const logEnabledRaw = env.LOGS_ENABLED;
  if (logEnabledRaw !== undefined && String(logEnabledRaw).trim() !== '') {
    const value = String(logEnabledRaw).trim().toLowerCase();
    if (!['true', 'false'].includes(value)) throw new Error('LOGS_ENABLED debe ser true o false.');
    config.logs = value === 'true';
  }

  const ratingSystem = config.ratingSystem || (config.ratingSystem = {});
  const ratingBooleanEnv = [
    ['RATING_ENABLED', 'enabled'],
    ['RATING_DM_USER', 'dmUser'],
  ];
  for (const [key, property] of ratingBooleanEnv) {
    if (env[key] === undefined || String(env[key]).trim() === '') continue;
    const value = String(env[key]).trim().toLowerCase();
    if (!['true', 'false'].includes(value)) throw new Error(`${key} debe ser true o false.`);
    ratingSystem[property] = value === 'true';
  }

  const lists = [
    ['STAFF_ROLE_IDS', config, 'rolesWhoHaveAccessToTheTickets'],
    ['BLOCKED_CREATOR_ROLE_IDS', config, 'rolesWhoCanNotCreateTickets'],
    ['OPEN_TICKET_PING_ROLE_IDS', config, 'roleToPingWhenOpenedId'],
    ['RATING_COMMENT_ROLE_IDS', config.ratingSystem || (config.ratingSystem = {}), 'commentRoles'],
    ['STAFF_APPLICATION_NOTIFY_ROLE_IDS', config.staffApplication || (config.staffApplication = {}), 'notifyRoleIds'],
  ];
  for (const [key, target, property] of lists) {
    // As above, an empty placeholder must preserve JSONC. To intentionally
    // clear a list, set the value to the explicit sentinel "[]".
    const raw = env[key];
    if (raw === undefined || String(raw).trim() === '') continue;
    target[property] = String(raw).trim() === '[]' ? [] : (parseEnvIdList(raw) ?? []);
  }

  for (const ticketType of (Array.isArray(config.ticketTypes) ? config.ticketTypes : [])) {
    const suffix = String(ticketType.codeName || '').replace(/[^a-z0-9]/gi, '_').toUpperCase();
    if (!suffix) continue;
    const typeVars = [
      [`TICKET_TYPE_${suffix}_STAFF_ROLE_IDS`, 'staffRoles', true],
      [`TICKET_TYPE_${suffix}_BLOCKED_ROLE_IDS`, 'cantAccess', true],
      [`TICKET_TYPE_${suffix}_REQUIRED_ROLE_IDS`, 'requiredRoles', true],
    ];
    for (const [key, property, isList] of typeVars) {
      const raw = env[key];
      // Empty placeholders in .env.example must not erase the type's JSONC
      // configuration. Use [] explicitly to clear a role list.
      if (raw === undefined || String(raw).trim() === '') continue;
      if (isList) {
        ticketType[property] = String(raw).trim() === '[]' ? [] : (parseEnvIdList(raw) ?? []);
      } else {
        ticketType[property] = String(raw).trim();
      }
    }
  }
  // Café Soporte brand palette: optional per-surface overrides.
  const embedColors = config.embedColors || (config.embedColors = {});
  const colorEnv = [
    ['CAFE_COLOR_MAIN', config, 'mainColor'],
    ['CAFE_COLOR_PANEL', embedColors, 'panel'],
    ['CAFE_COLOR_TICKET_OPENED', embedColors, 'ticketOpened'],
    ['CAFE_COLOR_TICKET_CLOSED', embedColors, 'ticketClosed'],
    ['CAFE_COLOR_TICKET_REOPENED', embedColors, 'ticketReopened'],
    ['CAFE_COLOR_TICKET_CLOSED_DM', embedColors, 'ticketClosedDM'],
    ['CAFE_COLOR_TICKET_LOG', embedColors, 'ticketLog'],
    ['CAFE_COLOR_RATING_REQUEST', embedColors, 'ratingRequest'],
    ['CAFE_COLOR_RATING_RECEIVED', embedColors, 'ratingReceived'],
    ['CAFE_COLOR_RATING_POST', embedColors, 'ratingPost'],
    ['CAFE_COLOR_STATS', embedColors, 'stats'],
    ['CAFE_COLOR_USER_STATS', embedColors, 'userStats'],
    ['CAFE_COLOR_UPDATE_AVAILABLE', embedColors, 'updateAvailable'],
  ];
  for (const [key, target, property] of colorEnv) {
    if (env[key] === undefined || String(env[key]).trim() === '') continue;
    const value = String(env[key]).trim();
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) {
      throw new Error(`${key} debe ser un color hexadecimal válido, por ejemplo #B86B2B.`);
    }
    target[property] = value;
  }

  const status = config.status || (config.status = {});
  const booleanEnv = [
    ['BOT_PRESENCE_ENABLED', 'enabled'],
    ['BOT_PRESENCE_DYNAMIC', 'dynamic'],
  ];
  for (const [key, property] of booleanEnv) {
    if (env[key] === undefined || String(env[key]).trim() === '') continue;
    const value = String(env[key]).trim().toLowerCase();
    if (!['true', 'false'].includes(value)) throw new Error(`${key} debe ser true o false.`);
    status[property] = value === 'true';
  }
  const presenceStrings = [
    ['BOT_PRESENCE_TEXT', 'text'],
    ['BOT_PRESENCE_DYNAMIC_TEXT', 'dynamicText'],
    ['BOT_PRESENCE_TYPE', 'type'],
    ['BOT_PRESENCE_STATUS', 'status'],
    ['BOT_PRESENCE_URL', 'url'],
  ];
  for (const [key, property] of presenceStrings) {
    if (env[key] !== undefined && String(env[key]).trim() !== '') {
      status[property] = property === 'type'
        ? String(env[key]).trim().toUpperCase()
        : property === 'status' ? String(env[key]).trim().toLowerCase()
          : String(env[key]).trim();
    }
  }
  if (env.BOT_PRESENCE_INTERVAL_MINUTES !== undefined && String(env.BOT_PRESENCE_INTERVAL_MINUTES).trim() !== '') {
    const interval = Number(env.BOT_PRESENCE_INTERVAL_MINUTES);
    if (!Number.isInteger(interval) || interval < 1 || interval > 1440) {
      throw new Error('BOT_PRESENCE_INTERVAL_MINUTES debe ser un número entero entre 1 y 1440.');
    }
    status.dynamicInterval = interval;
  }

  return config;
}

/** Replaces sample-only Discord IDs with empty values before validation. */
function sanitizeExamplePlaceholders(value) {
  const isPlaceholder = item => typeof item === 'string' &&
    /(?:_HERE$|^ROLE_ID(?:_|$)|^CHANNEL_ID(?:_|$)|^CATEGORY_ID(?:_|$)|^LOG_CHANNEL_ID(?:_|$))/.test(item);
  if (Array.isArray(value)) return value.filter(item => !isPlaceholder(item)).map(sanitizeExamplePlaceholders);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitizeExamplePlaceholders(item)]));
  }
  return isPlaceholder(value) ? '' : value;
}

/** Deep-merge objects; arrays and scalar values replace the defaults. */
function mergeConfig(base, override) {
  const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);
  for (const [key, value] of Object.entries(override)) {
    if (forbiddenKeys.has(key)) {
      throw new Error(`CONFIG_JSON contiene una clave no permitida: "${key}".`);
    }
    if (value && typeof value === 'object' && !Array.isArray(value) &&
        Object.hasOwn(base, key) && base[key] && typeof base[key] === 'object' &&
        !Array.isArray(base[key])) {
      mergeConfig(base[key], value);
    } else {
      Object.defineProperty(base, key, {
        value, enumerable: true, configurable: true, writable: true,
      });
    }
  }
  return base;
}

/**
 * Load repository defaults and apply environment-only configuration.
 * CONFIG_JSON is an optional advanced override for settings without a dedicated
 * environment variable. No config.jsonc file is created or required.
 */
function loadConfig(env = process.env) {
  if (!fs.existsSync(EXAMPLE_PATH)) {
    throw new Error('No se encontró config/config.example.jsonc; faltan los valores predeterminados.');
  }
  const raw = fs.readFileSync(EXAMPLE_PATH, 'utf-8');
  const stripped = stripJsonComments(raw);
  let config;
  try {
    config = sanitizeExamplePlaceholders(JSON.parse(stripped));
  } catch (error) {
    throw new Error(`No se pudieron cargar los valores predeterminados: ${error.message}`);
  }
  if (env.CONFIG_JSON && String(env.CONFIG_JSON).trim()) {
    let override;
    try {
      override = JSON.parse(String(env.CONFIG_JSON));
    } catch (error) {
      throw new Error(`CONFIG_JSON no contiene JSON válido: ${error.message}`);
    }
    if (!override || typeof override !== 'object' || Array.isArray(override)) {
      throw new Error('CONFIG_JSON debe ser un objeto JSON.');
    }
    mergeConfig(config, override);
  }
  return applyEnvironmentOverrides(config, env);
}
/**
 * Sort every configuration problem into the two buckets that decide whether the
 * bot is allowed to boot.
 *
 *   fatal    the config is broken — the bot refuses to start
 *   pending  the config is merely unfinished — the bot starts, but the ticket
 *            flow stays closed (see events/interactionCreate.js)
 *
 * The split exists because a fresh install has NO config.jsonc: loadConfig()
 * writes one from the example, and that example is nothing but placeholders.
 * Treating those as fatal — as this did until 09.09.2026 — means a brand new
 * install can never come up, and for a hosted bot that is a dead end: the editor
 * the operator is supposed to fix the file in lives in the bot's own dashboard,
 * which only exists while the bot is installed and running.
 *
 * The line between the buckets is what breaks if we carry on regardless. A
 * missing key or a wrong TYPE takes out unpredictable code paths; an ID that is
 * simply not filled in yet only breaks the ticket flow, and that flow is gated
 * on `pending` anyway.
 *
 * @param {object} config
 * @returns {{ fatal: string[], pending: string[] }}
 */
function inspectConfig(config) {
  const fatal   = [];
  const pending = [];

  const required = [
    ['openTicketChannelId',           'string'],
    ['ticketCategoryId',              'string'],
    ['ticketTypes',                   'array' ],
    ['rolesWhoHaveAccessToTheTickets','array' ],
    ['closeOption',                   'object'],
    ['mainColor',                     'string'],
  ];

  for (const [key, type] of required) {
    const val        = config[key];
    const actualType = Array.isArray(val) ? 'array' : typeof val;
    if (val === undefined || val === null) {
      fatal.push(`Missing required field: "${key}"`);
    } else if (actualType !== type) {
      fatal.push(`Field "${key}" must be a ${type}, got ${actualType}`);
    } else if (type === 'string' && val.trim() === '') {
      // Present but blank is the shape of an unfinished field, not a broken one.
      pending.push(`Field "${key}" is empty — please set a value.`);
    }
  }

  // mainColor must be a hex color (#rgb or #rrggbb) — otherwise EmbedBuilder
  // throws at runtime when sending the first embed. Fatal rather than pending
  // because it breaks EVERY embed the bot sends, not only the ticket flow.
  if (typeof config.mainColor === 'string' && config.mainColor.trim() !== ''
      && !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(config.mainColor.trim())) {
    fatal.push(`Field "mainColor" must be a hex color like "#2ee676", got "${config.mainColor}".`);
  }

  if (config.logs !== undefined && typeof config.logs !== 'boolean') {
    fatal.push('Field "logs" must be a boolean.');
  }
  if (config.ratingSystem !== undefined) {
    if (!config.ratingSystem || typeof config.ratingSystem !== 'object' || Array.isArray(config.ratingSystem)) {
      fatal.push('Field "ratingSystem" must be an object.');
    } else {
      if (config.ratingSystem.enabled !== undefined && typeof config.ratingSystem.enabled !== 'boolean') {
        fatal.push('Field "ratingSystem.enabled" must be a boolean.');
      }
      if (config.ratingSystem.dmUser !== undefined && typeof config.ratingSystem.dmUser !== 'boolean') {
        fatal.push('Field "ratingSystem.dmUser" must be a boolean.');
      }
    }
  }

  if (config.closeOption?.whoCanCloseTicket !== undefined &&
      !['EVERYONE', 'STAFFONLY'].includes(config.closeOption.whoCanCloseTicket)) {
    fatal.push('Field "closeOption.whoCanCloseTicket" must be EVERYONE or STAFFONLY.');
  }
  if (config.reopenOption !== undefined) {
    if (!config.reopenOption || typeof config.reopenOption !== 'object' || Array.isArray(config.reopenOption)) {
      fatal.push('Field "reopenOption" must be an object.');
    } else if (config.reopenOption.whoCanReopen !== undefined &&
        !['EVERYONE', 'STAFFONLY'].includes(config.reopenOption.whoCanReopen)) {
      fatal.push('Field "reopenOption.whoCanReopen" must be EVERYONE or STAFFONLY.');
    }
  }

  if (config.embedText !== undefined) {
    if (!config.embedText || typeof config.embedText !== 'object' || Array.isArray(config.embedText)) {
      fatal.push('Field "embedText" must be an object.');
    } else {
      for (const [key, value] of Object.entries(config.embedText)) {
        if (typeof value !== 'string') fatal.push(`Field "embedText.${key}" must be a string.`);
        else {
          const limit = key === 'panelDescription' ? 3700 : key === 'panelFooter' ? 1800 : key.toLowerCase().includes('title') ? 256 : key.toLowerCase().includes('footer') ? 2048 : 4096;
          if (value.length > limit) fatal.push(`Field "embedText.${key}" exceeds Discord's ${limit}-character limit.`);
        }
      }
    }
  }
  if (config.embedColors !== undefined) {
    if (!config.embedColors || typeof config.embedColors !== 'object' || Array.isArray(config.embedColors)) {
      fatal.push('Field "embedColors" must be an object.');
    } else {
      for (const [key, value] of Object.entries(config.embedColors)) {
        if (typeof value !== 'string' || (value !== '' && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value))) {
          fatal.push(`Field "embedColors.${key}" must be empty or a valid hex color.`);
        }
      }
    }
  }

  if (config.businessHours !== undefined) {
    const hours = config.businessHours;
    if (!hours || typeof hours !== 'object' || Array.isArray(hours)) {
      fatal.push('Field "businessHours" must be an object.');
    } else {
      if (hours.enabled !== undefined && typeof hours.enabled !== 'boolean') {
        fatal.push('Field "businessHours.enabled" must be a boolean.');
      }
      try { new Intl.DateTimeFormat('en-US', { timeZone: hours.timezone || 'America/Santiago' }); }
      catch { fatal.push('Field "businessHours.timezone" must be a valid IANA timezone.'); }
      if (!Array.isArray(hours.days) || hours.days.length === 0 ||
          hours.days.some(day => !Number.isInteger(day) || day < 0 || day > 6) ||
          new Set(hours.days).size !== hours.days.length) {
        fatal.push('Field "businessHours.days" must contain unique weekday numbers from 0 (Sunday) to 6 (Saturday).');
      }
      const validClock = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
      if (!validClock(hours.start) || !validClock(hours.end) || hours.start >= hours.end) {
        fatal.push('Fields "businessHours.start" and "businessHours.end" must be valid 24-hour times, with start before end.');
      }
    }
  }
  if (config.status !== undefined) {
    const presence = config.status;
    if (!presence || typeof presence !== 'object' || Array.isArray(presence)) {
      fatal.push('Field "status" must be an object.');
    } else {
      if (presence.enabled !== undefined && typeof presence.enabled !== 'boolean') {
        fatal.push('Field "status.enabled" must be a boolean.');
      }
      if (presence.dynamic !== undefined && typeof presence.dynamic !== 'boolean') {
        fatal.push('Field "status.dynamic" must be a boolean.');
      }
      if (presence.type !== undefined && !['PLAYING', 'WATCHING', 'LISTENING', 'STREAMING', 'COMPETING'].includes(String(presence.type).toUpperCase())) {
        fatal.push('Field "status.type" must be PLAYING, WATCHING, LISTENING, STREAMING or COMPETING.');
      }
      if (presence.status !== undefined && !['online', 'idle', 'dnd', 'invisible'].includes(String(presence.status).toLowerCase())) {
        fatal.push('Field "status.status" must be online, idle, dnd or invisible.');
      }
      if (presence.dynamicInterval !== undefined &&
          (!Number.isInteger(presence.dynamicInterval) || presence.dynamicInterval < 1 || presence.dynamicInterval > 1440)) {
        fatal.push('Field "status.dynamicInterval" must be an integer from 1 to 1440.');
      }
      if (String(presence.type).toUpperCase() === 'STREAMING' && presence.url &&
          !/^https?:\/\//i.test(presence.url)) {
        fatal.push('Field "status.url" must be a valid HTTP(S) URL for STREAMING presence.');
      }
    }
  }

  if (config.responseSla !== undefined) {
    const sla = config.responseSla;
    if (!sla || typeof sla !== 'object' || Array.isArray(sla)) {
      fatal.push('Field "responseSla" must be an object.');
    } else {
      if (sla.enabled !== undefined && typeof sla.enabled !== 'boolean') {
        fatal.push('Field "responseSla.enabled" must be a boolean.');
      }
      if (sla.targetHours !== undefined &&
        (!Number.isFinite(sla.targetHours) || sla.targetHours <= 0 || sla.targetHours > 720)) {
        fatal.push('Field "responseSla.targetHours" must be a number greater than 0 and at most 720.');
      }
    }
  }

  // ── Discord IDs must actually be Discord IDs ────────────────────────────────
  // Without this, the example placeholders ("ROLE_ID_TEAM", "CHANNEL_ID_HERE")
  // sail straight through: the bot starts happily and then dies on the FIRST
  // ticket with a cryptic discord.js error ("Supplied parameter is not a cached
  // User or Role"), which tells the operator nothing about what to fix.
  //
  // These are all `pending`: naming the field is the point, and the ticket flow
  // is closed until they are filled in, so the cryptic error can no longer
  // happen. A typo'd id lands here too — from the outside it is indistinguishable
  // from a field nobody has got round to yet.
  const SNOWFLAKE = /^\d{17,20}$/;
  const isPlaceholder = (v) => typeof v === 'string' && /_HERE$|^ROLE_ID|^CHANNEL_ID|^CATEGORY_ID/.test(v);

  const checkId = (value, field) => {
    if (value === undefined || value === null || value === '') return; // optional/empty is fine
    if (SNOWFLAKE.test(String(value))) return;
    pending.push(
      isPlaceholder(value)
        ? `Field "${field}" is still the example placeholder ("${value}"). Replace it with a real Discord ID.`
        : `Field "${field}" is not a valid Discord ID: "${value}" (expected 17–20 digits).`,
    );
  };
  const checkIdList = (list, field) => {
    if (!Array.isArray(list)) return;
    list.forEach((v, i) => checkId(v, `${field}[${i}]`));
  };

  checkId(config.openTicketChannelId, 'openTicketChannelId');
  checkId(config.ticketCategoryId, 'ticketCategoryId');
  if (config.logs) {
    if (!config.logsChannelId) pending.push('logsChannelId is required when logs are enabled; set LOGS_CHANNEL_ID.');
    else checkId(config.logsChannelId, 'logsChannelId');
  }
  if (config.ratingSystem?.enabled) {
    if (!config.ratingSystem.ratingsChannelId) {
      pending.push('ratingSystem.ratingsChannelId is required when ratings are enabled; set RATINGS_CHANNEL_ID or disable RATING_ENABLED.');
    } else {
      checkId(config.ratingSystem.ratingsChannelId, 'ratingSystem.ratingsChannelId');
    }
  }

  checkIdList(config.rolesWhoHaveAccessToTheTickets, 'rolesWhoHaveAccessToTheTickets');
  checkIdList(config.rolesWhoCanNotCreateTickets, 'rolesWhoCanNotCreateTickets');
  if (config.pingRoleWhenOpened) checkIdList(config.roleToPingWhenOpenedId, 'roleToPingWhenOpenedId');

  // A ticket must have at least one configured staff role; otherwise the
  // creator and bot would be the only members able to access the channel.
  const globalStaffRoles = Array.isArray(config.rolesWhoHaveAccessToTheTickets)
    ? config.rolesWhoHaveAccessToTheTickets : [];
  if (Array.isArray(config.ticketTypes)) {
    config.ticketTypes.forEach((type, index) => {
      if (type?.enabled === false) return;
      const effectiveRoles = Array.isArray(type?.staffRoles) && type.staffRoles.length > 0
        ? type.staffRoles : globalStaffRoles;
      if (effectiveRoles.length === 0) {
        pending.push(`ticketTypes[${index}] (${type?.codeName || 'sin código'}) needs at least one staff role in staffRoles or STAFF_ROLE_IDS.`);
      }
    });
  }

  if (Array.isArray(config.ticketTypes)) {
    config.ticketTypes.forEach((t, i) => {
      checkIdList(t?.staffRoles, `ticketTypes[${i}].staffRoles`);
      checkIdList(t?.cantAccess, `ticketTypes[${i}].cantAccess`);
      checkIdList(t?.requiredRoles, `ticketTypes[${i}].requiredRoles`);
    });
  }

  if (Array.isArray(config.ticketTypes)) {
    if (config.ticketTypes.length === 0) {
      fatal.push('ticketTypes must contain at least one entry.');
    }
    if (config.ticketTypes.length > 25) {
      fatal.push('ticketTypes cannot have more than 25 entries (Discord limit).');
    }
    const seenTypeCodes = new Set();
    config.ticketTypes.forEach((t, i) => {
      if (!t || typeof t !== 'object' || Array.isArray(t)) {
        fatal.push(`ticketTypes[${i}] must be an object.`);
        return;
      }
      if (typeof t.codeName !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(t.codeName)) {
        fatal.push(`ticketTypes[${i}].codeName must use 1–32 letters, numbers, underscores or hyphens.`);
      } else if (seenTypeCodes.has(t.codeName)) {
        fatal.push(`ticketTypes[${i}].codeName "${t.codeName}" is duplicated.`);
      } else {
        seenTypeCodes.add(t.codeName);
      }
      if (typeof t.name !== 'string' || !t.name.trim() || t.name.length > 100) {
        fatal.push(`ticketTypes[${i}].name must contain 1–100 characters.`);
      }
      if (t.description !== undefined && (typeof t.description !== 'string' || t.description.length > 100)) {
        fatal.push(`ticketTypes[${i}].description must be a string of at most 100 characters.`);
      }
      if (t.emoji !== undefined && (typeof t.emoji !== 'string' || t.emoji.length > 100)) {
        fatal.push(`ticketTypes[${i}].emoji must be a string of at most 100 characters.`);
      }
      if (t.color !== undefined && t.color !== '' && (typeof t.color !== 'string' || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(t.color))) {
        fatal.push(`ticketTypes[${i}].color must be a valid hexadecimal color.`);
      }
      if (t.customDescription !== undefined &&
          (typeof t.customDescription !== 'string' || t.customDescription.length > 3500)) {
        fatal.push(`ticketTypes[${i}].customDescription must be a string of at most 3500 characters.`);
      }
      if (t.ticketNameOption !== undefined && typeof t.ticketNameOption !== 'string') {
        fatal.push(`ticketTypes[${i}].ticketNameOption must be a string.`);
      }
      if (t.priority !== undefined && !['low', 'medium', 'high', 'urgent'].includes(t.priority)) {
        fatal.push(`ticketTypes[${i}].priority must be low, medium, high or urgent.`);
      }
      if (t.enabled !== undefined && typeof t.enabled !== 'boolean') {
        fatal.push(`ticketTypes[${i}].enabled must be a boolean.`);
      }
      for (const roleField of ['staffRoles', 'cantAccess', 'requiredRoles']) {
        if (t[roleField] !== undefined && !Array.isArray(t[roleField])) {
          fatal.push(`ticketTypes[${i}].${roleField} must be an array.`);
        }
      }
      if (t.askQuestions !== undefined && typeof t.askQuestions !== 'boolean') {
        fatal.push(`ticketTypes[${i}].askQuestions must be a boolean.`);
      }
      if (t.questions !== undefined && !Array.isArray(t.questions)) {
        fatal.push(`ticketTypes[${i}].questions must be an array.`);
      } else if (Array.isArray(t.questions)) {
        if (t.questions.length > 5) {
          fatal.push(`ticketTypes[${i}].questions cannot contain more than 5 entries (Discord modal limit).`);
        }
        t.questions.forEach((q, questionIndex) => {
          const prefix = `ticketTypes[${i}].questions[${questionIndex}]`;
          if (!q || typeof q !== 'object' || Array.isArray(q)) {
            fatal.push(`${prefix} must be an object.`);
            return;
          }
          if (typeof q.label !== 'string' || !q.label.trim() || q.label.length > 45) {
            fatal.push(`${prefix}.label must contain 1–45 characters.`);
          }
          if (q.placeholder !== undefined && (typeof q.placeholder !== 'string' || q.placeholder.length > 100)) {
            fatal.push(`${prefix}.placeholder must be a string of at most 100 characters.`);
          }
          if (q.style !== undefined && !['SHORT', 'PARAGRAPH'].includes(q.style)) {
            fatal.push(`${prefix}.style must be SHORT or PARAGRAPH.`);
          }
          if (q.required !== undefined && typeof q.required !== 'boolean') {
            fatal.push(`${prefix}.required must be a boolean.`);
          }
          const minLength = q.minLength ?? 0;
          const maxLength = q.maxLength ?? 500;
          if (!Number.isInteger(minLength) || minLength < 0 || minLength > 1024) {
            fatal.push(`${prefix}.minLength must be an integer from 0 to 1024.`);
          }
          if (!Number.isInteger(maxLength) || maxLength < 1 || maxLength > 1024) {
            fatal.push(`${prefix}.maxLength must be an integer from 1 to 1024.`);
          }
          if (Number.isInteger(minLength) && Number.isInteger(maxLength) && minLength > maxLength) {
            fatal.push(`${prefix}.minLength cannot exceed maxLength.`);
          }
        });
      }
    });
  }

  // Without these the bot cannot even reach Discord, so there is nothing to keep
  // running for.
  if (!process.env.TOKEN) {
    fatal.push('Environment variable TOKEN is not set.');
  } else if (/PEGA_AQUI|CHANGE_ME|YOUR_TOKEN/i.test(process.env.TOKEN)) {
    fatal.push('Environment variable TOKEN still contains the example placeholder.');
  }
  const snowflakeEnv = /^\d{17,20}$/;
  if (!process.env.CLIENT_ID) fatal.push('Environment variable CLIENT_ID is not set.');
  else if (!snowflakeEnv.test(String(process.env.CLIENT_ID))) pending.push('CLIENT_ID no parece un ID de aplicación de Discord válido (17–20 dígitos).');
  if (!process.env.GUILD_ID) fatal.push('Environment variable GUILD_ID is not set.');
  else if (!snowflakeEnv.test(String(process.env.GUILD_ID))) pending.push('GUILD_ID no parece un ID de servidor de Discord válido (17–20 dígitos).');

  return { fatal, pending };
}

/**
 * Every configuration problem, fatal and pending in one list.
 *
 * Kept as-is for the dashboard, which validates an edited config.jsonc before
 * saving it: there the operator must see everything that is still wrong, not
 * only what would stop the bot from booting.
 *
 * @param {object} config
 * @returns {string[]} Array of error messages (empty = valid)
 */
function validateConfig(config) {
  const { fatal, pending } = inspectConfig(config);
  return [...fatal, ...pending];
}

// stripJsonComments is exported so the dashboard can validate an edited
// config.jsonc with exactly the same parser the bot boots with — a file the
// dashboard accepts must never be one the bot then refuses to start on.
module.exports = { loadConfig, inspectConfig, validateConfig, stripJsonComments, describeParseError, parseEnvIdList, applyEnvironmentOverrides, sanitizeExamplePlaceholders, mergeConfig };
