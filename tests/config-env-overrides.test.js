const test = require('node:test');
const assert = require('node:assert/strict');
const { applyEnvironmentOverrides, parseEnvIdList } = require('../src/config');

const ID_A = '123456789012345678';
const ID_B = '234567890123456789';

const base = () => ({
  openTicketChannelId: 'old-channel',
  attributionChannelId: 'old-attribution',
  logsChannelId: 'old-logs',
  rolesWhoHaveAccessToTheTickets: ['old-role'],
  rolesWhoCanNotCreateTickets: [],
  roleToPingWhenOpenedId: [],
  ratingSystem: { ratingsChannelId: 'old-ratings', commentRoles: [] },
  staffApplication: { channelId: 'old-application', reviewChannelId: 'old-review', notifyRoleIds: [] },
  ticketCategoryId: '',
  status: { enabled: true, dynamic: true, dynamicInterval: 5, text: 'old', dynamicText: 'old {open}', type: 'WATCHING', status: 'online', url: '' },
  mainColor: '#B86B2B',
  embedColors: { panel: '#B86B2B', ticketClosed: '#6E473B' },
  claimOption: { categoryWhenClaimed: '' },
  closeOption: { closeTicketCategoryId: '' },
  ticketTypes: [
    { codeName: 'support', staffRoles: [], cantAccess: [], requiredRoles: [] },
    { codeName: 'report', staffRoles: [], cantAccess: [], requiredRoles: [] },
    { codeName: 'request', staffRoles: [], cantAccess: [], requiredRoles: [] },
  ],
});

test('parseEnvIdList handles comma-separated IDs and empty optional values', () => {
  assert.deepEqual(parseEnvIdList(` ${ID_A}, ${ID_B} `), [ID_A, ID_B]);
  assert.deepEqual(parseEnvIdList(''), []);
  assert.equal(parseEnvIdList(undefined), null);
});

test('environment overrides scalar channel and category IDs', () => {
  const config = applyEnvironmentOverrides(base(), {
    OPEN_TICKET_CHANNEL_ID: ID_A,
    ATTRIBUTION_CHANNEL_ID: ID_B,
    LOGS_CHANNEL_ID: ID_B,
    RATINGS_CHANNEL_ID: ID_A,
    TICKETS_CATEGORY_ID: ID_B,
  });
  assert.equal(config.openTicketChannelId, ID_A);
  assert.equal(config.attributionChannelId, ID_B);
  assert.equal(config.logsChannelId, ID_B);
  assert.equal(config.ratingSystem.ratingsChannelId, ID_A);
  assert.equal(config.ticketCategoryId, ID_B);
});

test('environment overrides global and per-type role lists', () => {
  const config = applyEnvironmentOverrides(base(), {
    STAFF_ROLE_IDS: `${ID_A},${ID_B}`,
    BLOCKED_CREATOR_ROLE_IDS: ID_B,
    OPEN_TICKET_PING_ROLE_IDS: ID_A,
    RATING_COMMENT_ROLE_IDS: ID_B,
    TICKET_TYPE_SUPPORT_STAFF_ROLE_IDS: ID_B,
    TICKET_TYPE_SUPPORT_BLOCKED_ROLE_IDS: ID_A,
    TICKET_TYPE_SUPPORT_REQUIRED_ROLE_IDS: `${ID_A}, ${ID_B}`,
    TICKET_TYPE_REPORT_STAFF_ROLE_IDS: ID_B,
  });
  assert.deepEqual(config.rolesWhoHaveAccessToTheTickets, [ID_A, ID_B]);
  assert.deepEqual(config.rolesWhoCanNotCreateTickets, [ID_B]);
  assert.deepEqual(config.roleToPingWhenOpenedId, [ID_A]);
  assert.deepEqual(config.ratingSystem.commentRoles, [ID_B]);
  assert.deepEqual(config.ticketTypes[0].staffRoles, [ID_B]);
  assert.deepEqual(config.ticketTypes[0].cantAccess, [ID_A]);
  assert.deepEqual(config.ticketTypes[0].requiredRoles, [ID_A, ID_B]);
  assert.deepEqual(config.ticketTypes[1].staffRoles, [ID_B]);
});

test('unset environment variables preserve config.jsonc values', () => {
  const original = base();
  const config = applyEnvironmentOverrides(original, {});
  assert.equal(config.openTicketChannelId, 'old-channel');
  assert.deepEqual(config.rolesWhoHaveAccessToTheTickets, ['old-role']);
});

test('blank environment placeholders preserve JSONC values; explicit [] clears a role list', () => {
  const config = applyEnvironmentOverrides(base(), {
    OPEN_TICKET_CHANNEL_ID: '',
    STAFF_ROLE_IDS: '',
    TICKETS_CATEGORY_ID: '   ',
    BLOCKED_CREATOR_ROLE_IDS: '[]',
  });
  assert.equal(config.openTicketChannelId, 'old-channel');
  assert.deepEqual(config.rolesWhoHaveAccessToTheTickets, ['old-role']);
  assert.equal(config.ticketCategoryId, '');
  assert.deepEqual(config.rolesWhoCanNotCreateTickets, []);
});

test('example placeholders are sanitized and JSON overrides merge recursively', () => {
  const { sanitizeExamplePlaceholders, mergeConfig } = require('../src/config');
  const result = sanitizeExamplePlaceholders({
    channel: 'CHANNEL_ID_HERE',
    roles: ['ROLE_ID_TEAM', ID_A],
    text: 'Este texto permanece',
    nested: { category: 'CATEGORY_ID_HERE' },
  });
  assert.equal(result.channel, '');
  assert.deepEqual(result.roles, [ID_A]);
  assert.equal(result.text, 'Este texto permanece');
  assert.equal(result.nested.category, '');
  assert.deepEqual(mergeConfig({ nested: { a: 1, b: 2 }, list: [1] }, {
    nested: { b: 3 }, list: [2],
  }), { nested: { a: 1, b: 3 }, list: [2] });
});

test('loadConfig uses repository defaults plus environment without config.jsonc', () => {
  const { loadConfig } = require('../src/config');
  const config = loadConfig({
    OPEN_TICKET_CHANNEL_ID: ID_A,
    TICKETS_CATEGORY_ID: ID_B,
    STAFF_ROLE_IDS: ID_B,
    BOT_PRESENCE_ENABLED: 'false',
    BOT_PRESENCE_DYNAMIC: 'true',
    BOT_PRESENCE_TEXT: 'Atendiendo',
    BOT_PRESENCE_TYPE: 'PLAYING',
    BOT_PRESENCE_STATUS: 'dnd',
    BOT_PRESENCE_INTERVAL_MINUTES: '7',
    CONFIG_JSON: JSON.stringify({ mainColor: '#123456', closeOption: { dmUser: false } }),
  });
  assert.equal(config.openTicketChannelId, ID_A);
  assert.equal(config.ticketCategoryId, ID_B);
  assert.deepEqual(config.rolesWhoHaveAccessToTheTickets, [ID_B]);
  assert.equal(config.status.enabled, false);
  assert.equal(config.status.dynamic, true);
  assert.equal(config.status.text, 'Atendiendo');
  assert.equal(config.status.type, 'PLAYING');
  assert.equal(config.status.status, 'dnd');
  assert.equal(config.status.dynamicInterval, 7);
  assert.equal(config.mainColor, '#123456');
  assert.equal(config.closeOption.dmUser, false);
});

test('Café Soporte palette ENV overrides main and embed colors', () => {
  const config = applyEnvironmentOverrides(base(), {
    CAFE_COLOR_MAIN: '#586E38',
    CAFE_COLOR_PANEL: '#F2B857',
    CAFE_COLOR_TICKET_CLOSED: '#3B2216',
  });
  assert.equal(config.mainColor, '#586E38');
  assert.equal(config.embedColors.panel, '#F2B857');
  assert.equal(config.embedColors.ticketClosed, '#3B2216');
});

test('rating ENV controls enablement and both delivery destinations', () => {
  const config = applyEnvironmentOverrides(base(), {
    RATING_ENABLED: 'true',
    RATING_DM_USER: 'true',
    RATINGS_CHANNEL_ID: ID_B,
  });
  assert.equal(config.ratingSystem.enabled, true);
  assert.equal(config.ratingSystem.dmUser, true);
  assert.equal(config.ratingSystem.ratingsChannelId, ID_B);
  const disabled = applyEnvironmentOverrides(base(), {
    RATING_ENABLED: 'false',
    RATING_DM_USER: 'false',
  });
  assert.equal(disabled.ratingSystem.enabled, false);
  assert.equal(disabled.ratingSystem.dmUser, false);
  assert.throws(() => applyEnvironmentOverrides(base(), { RATING_ENABLED: 'yes' }), /true o false/);
});

test('rating embed colors can be overridden through ENV', () => {
  const config = applyEnvironmentOverrides(base(), {
    CAFE_COLOR_RATING_RECEIVED: '#586E38',
    CAFE_COLOR_RATING_POST: '#F2B857',
  });
  assert.equal(config.embedColors.ratingReceived, '#586E38');
  assert.equal(config.embedColors.ratingPost, '#F2B857');
});

test('Café Soporte palette ENV rejects malformed hex colors', () => {
  assert.throws(() => applyEnvironmentOverrides(base(), { CAFE_COLOR_MAIN: 'orange' }), /color hexadecimal válido/);
  assert.throws(() => applyEnvironmentOverrides(base(), { CAFE_COLOR_PANEL: '#12' }), /color hexadecimal válido/);
});

test('presence ENV rejects invalid boolean and interval values', () => {
  assert.throws(() => applyEnvironmentOverrides(base(), { BOT_PRESENCE_ENABLED: 'yes' }), /true o false/);
  assert.throws(() => applyEnvironmentOverrides(base(), { BOT_PRESENCE_INTERVAL_MINUTES: '0' }), /entre 1 y 1440/);
});

test('banner image URLs can be configured through ENV and must be direct HTTPS image links', () => {
  const config = applyEnvironmentOverrides(base(), {
    CAFE_PANEL_BANNER_URL: 'https://cdn.example.com/panel.webp',
    CAFE_TICKET_OPEN_BANNER_URL: 'https://cdn.example.com/open.png',
    CAFE_TICKET_CLOSED_BANNER_URL: 'https://cdn.example.com/closed.jpg',
  });
  assert.equal(config.panel.banner.url, 'https://cdn.example.com/panel.webp');
  assert.equal(config.panel.banner.enabled, true);
  assert.equal(config.ticketBanners.open.url, 'https://cdn.example.com/open.png');
  assert.equal(config.ticketBanners.open.enabled, true);
  assert.equal(config.ticketBanners.closed.url, 'https://cdn.example.com/closed.jpg');
  assert.equal(config.ticketBanners.closed.enabled, true);
  assert.throws(() => applyEnvironmentOverrides(base(), { CAFE_PANEL_BANNER_URL: 'http://cdn.example.com/panel.png' }), /HTTPS/);
  assert.throws(() => applyEnvironmentOverrides(base(), { CAFE_PANEL_BANNER_URL: 'https://example.com/gallery' }), /enlace HTTPS directo/);
});

test('mergeConfig rejects prototype-polluting keys at every object level', () => {
  const { mergeConfig } = require('../src/config');
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const payload = JSON.parse(`{"${key}":{"polluted":true}}`);
    assert.throws(() => mergeConfig({}, payload), /clave no permitida/);
  }
  assert.equal(Object.prototype.polluted, undefined);
});

test('LOGS_ENABLED is a strict boolean ENV override', () => {
  assert.equal(applyEnvironmentOverrides(base(), { LOGS_ENABLED: 'true' }).logs, true);
  assert.equal(applyEnvironmentOverrides(base(), { LOGS_ENABLED: 'false' }).logs, false);
  assert.throws(() => applyEnvironmentOverrides(base(), { LOGS_ENABLED: 'yes' }), /LOGS_ENABLED debe ser true o false/);
});


test('environment overrides staff application panel, review channel and notification roles', () => {
  const config = applyEnvironmentOverrides(base(), {
    STAFF_APPLICATION_CHANNEL_ID: ID_A,
    STAFF_APPLICATION_REVIEW_CHANNEL_ID: ID_B,
    STAFF_APPLICATION_NOTIFY_ROLE_IDS: ID_A + ',' + ID_B,
  });
  assert.equal(config.staffApplication.channelId, ID_A);
  assert.equal(config.staffApplication.reviewChannelId, ID_B);
  assert.deepEqual(config.staffApplication.notifyRoleIds, [ID_A, ID_B]);
});
