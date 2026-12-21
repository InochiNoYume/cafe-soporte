/**
 * Config validation tests.
 *
 * Regression guard for a real failure: the example placeholders ("ROLE_ID_TEAM",
 * "CHANNEL_ID_HERE") passed validation, so the bot started fine and then died on
 * the FIRST ticket with a discord.js error that named neither the field nor the
 * file ("Supplied parameter is not a cached User or Role"). Validation must
 * catch this at boot and say exactly what to fix.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateConfig } = require('../src/config');

const ID = '123456789012345678'; // a valid 18-digit snowflake

const base = () => ({
  mainColor: '#5eb131',
  openTicketChannelId: ID,
  ticketCategoryId: ID,
  rolesWhoHaveAccessToTheTickets: [ID],
  closeOption: {},
  ticketTypes: [{ codeName: 'support', name: 'Support' }],
});

// TOKEN/CLIENT_ID/GUILD_ID are checked from the environment; ignore them here.
const errorsOf = (cfg) => validateConfig(cfg).filter(e => !e.startsWith('Environment variable'));

test('a fully valid config produces no errors', () => {
  assert.deepEqual(errorsOf(base()), []);
});

test('the example ROLE_ID placeholder is rejected, and named', () => {
  const cfg = base();
  cfg.rolesWhoHaveAccessToTheTickets = ['ROLE_ID_TEAM', 'ROLE_ID_SUPPORT'];

  const errors = errorsOf(cfg);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /rolesWhoHaveAccessToTheTickets\[0\]/);
  assert.match(errors[0], /placeholder/i);
  assert.match(errors[1], /rolesWhoHaveAccessToTheTickets\[1\]/);
});

test('the example CHANNEL_ID placeholder is rejected', () => {
  const cfg = base();
  cfg.openTicketChannelId = 'CHANNEL_ID_HERE';
  assert.match(errorsOf(cfg)[0], /openTicketChannelId.*placeholder/i);
});

test('a non-placeholder but malformed id is rejected too', () => {
  const cfg = base();
  cfg.openTicketChannelId = '12345'; // too short to be a snowflake
  assert.match(errorsOf(cfg)[0], /not a valid Discord ID/);
});

test('empty optional ids are allowed', () => {
  const cfg = base();
  cfg.claimOption = { categoryWhenClaimed: '' };
  cfg.closeOption = { closeTicketCategoryId: '' };
  assert.deepEqual(errorsOf(cfg), []);
});

test('ids are only validated for the features that are switched on', () => {
  const cfg = base();
  // logs is off → logsChannelId may stay a placeholder without breaking the boot
  cfg.logs = false;
  cfg.logsChannelId = 'LOG_CHANNEL_ID_HERE';
  cfg.pingRoleWhenOpened = false;
  cfg.roleToPingWhenOpenedId = ['ROLE_ID_TEAM'];
  assert.deepEqual(errorsOf(cfg), []);

  // …but as soon as they are enabled, the placeholder is an error
  cfg.logs = true;
  assert.match(errorsOf(cfg)[0], /logsChannelId/);
});

test('a still-invalid mainColor is caught (unchanged behaviour)', () => {
  const cfg = base();
  cfg.mainColor = 'green';
  assert.match(errorsOf(cfg)[0], /mainColor/);
});

test('ticket type enabled must be a boolean when provided', () => {
  const cfg = base();
  cfg.ticketTypes[0].enabled = false;
  assert.deepEqual(errorsOf(cfg), []);
  cfg.ticketTypes[0].enabled = 'false';
  assert.match(errorsOf(cfg)[0], /ticketTypes\[0\]\.enabled must be a boolean/);
});

test('embed customization accepts valid colors and rejects malformed values', () => {
  const cfg = base();
  cfg.embedText = { panelTitle: 'Ayuda {user}' };
  cfg.embedColors = { panel: '#D98BB8', ticketClosed: '' };
  assert.deepEqual(errorsOf(cfg), []);
  cfg.embedColors.panel = 'pink';
  assert.match(errorsOf(cfg)[0], /embedColors\.panel/);
});

test('ticket questions support optional fields and valid modal constraints', () => {
  const cfg = base();
  cfg.ticketTypes[0].askQuestions = true;
  cfg.ticketTypes[0].questions = [{
    label: 'Detalles',
    placeholder: 'Explica tu consulta',
    style: 'PARAGRAPH',
    required: false,
    minLength: 0,
    maxLength: 1024,
  }];
  assert.deepEqual(errorsOf(cfg), []);
});

test('ticket question validation rejects more than five questions', () => {
  const cfg = base();
  cfg.ticketTypes[0].questions = Array.from({ length: 6 }, (_, i) => ({ label: `Pregunta ${i + 1}` }));
  assert.ok(errorsOf(cfg).some(error => /more than 5 entries/.test(error)));
});

test('ticket question validation rejects invalid labels, styles and lengths', () => {
  const cfg = base();
  cfg.ticketTypes[0].questions = [{ label: '', style: 'LONG', required: 'yes', minLength: 20, maxLength: 10 }];
  const errors = errorsOf(cfg);
  assert.ok(errors.some(error => /label must contain/.test(error)));
  assert.ok(errors.some(error => /style must be SHORT or PARAGRAPH/.test(error)));
  assert.ok(errors.some(error => /required must be a boolean/.test(error)));
  assert.ok(errors.some(error => /minLength cannot exceed maxLength/.test(error)));
});

test('ticket types inherit the single shared ticket category', () => {
  const cfg = base();
  assert.equal(cfg.ticketCategoryId, ID);
  assert.equal(Object.hasOwn(cfg.ticketTypes[0], 'categoryId'), false);
  assert.deepEqual(errorsOf(cfg), []);
});


test('CLIENT_ID and GUILD_ID accept 17–20 digit Discord snowflakes', () => {
  const previousClientId = process.env.CLIENT_ID;
  const previousGuildId = process.env.GUILD_ID;
  try {
    process.env.CLIENT_ID = '123456789012345678';
    process.env.GUILD_ID = '234567890123456789';
    let errors = validateConfig(base()).filter(error =>
      error.includes('CLIENT_ID') || error.includes('GUILD_ID'));
    assert.deepEqual(errors, []);

    process.env.CLIENT_ID = '12345';
    process.env.GUILD_ID = 'not-a-snowflake';
    errors = validateConfig(base()).filter(error =>
      error.includes('CLIENT_ID') || error.includes('GUILD_ID'));
    assert.equal(errors.length, 2);
    assert.match(errors[0], /CLIENT_ID.*17–20 dígitos/);
    assert.match(errors[1], /GUILD_ID.*17–20 dígitos/);

    // Boundary regression: exactly 17 and 20 digits are valid; 16 and 21 are not.
    process.env.CLIENT_ID = '1234567890123456';
    process.env.GUILD_ID = '123456789012345678901';
    errors = validateConfig(base()).filter(error =>
      error.includes('CLIENT_ID') || error.includes('GUILD_ID'));
    assert.equal(errors.length, 2);
    assert.match(errors[0], /CLIENT_ID.*17–20 dígitos/);
    assert.match(errors[1], /GUILD_ID.*17–20 dígitos/);

    // Both boundary lengths remain accepted.
    process.env.CLIENT_ID = '12345678901234567';
    process.env.GUILD_ID = '12345678901234567890';
    errors = validateConfig(base()).filter(error =>
      error.includes('CLIENT_ID') || error.includes('GUILD_ID'));
    assert.deepEqual(errors, []);
  } finally {
    if (previousClientId === undefined) delete process.env.CLIENT_ID;
    else process.env.CLIENT_ID = previousClientId;
    if (previousGuildId === undefined) delete process.env.GUILD_ID;
    else process.env.GUILD_ID = previousGuildId;
  }
});
