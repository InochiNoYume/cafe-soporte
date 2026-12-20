const test = require('node:test');
const assert = require('node:assert/strict');

const { loadDashboardConfig } = require('../src/dashboard/config');

test('DASHBOARD_PORT takes precedence over host-provided ports', () => {
  const cfg = loadDashboardConfig({ DASHBOARD_PORT: '3100', SERVER_PORT: '40492', PORT: '8080' });
  assert.equal(cfg.port, 3100);
});

test('Pterodactyl SERVER_PORT is used when DASHBOARD_PORT is unset', () => {
  const cfg = loadDashboardConfig({ SERVER_PORT: '40492' });
  assert.equal(cfg.port, 40492);
  assert.equal(cfg.publicUrl, 'http://127.0.0.1:40492');
});

test('generic PORT is used when dashboard and Pterodactyl ports are unset', () => {
  const cfg = loadDashboardConfig({ PORT: '8080' });
  assert.equal(cfg.port, 8080);
});

test('the existing 3010 default remains when no host port is supplied', () => {
  const cfg = loadDashboardConfig({});
  assert.equal(cfg.port, 3010);
});
