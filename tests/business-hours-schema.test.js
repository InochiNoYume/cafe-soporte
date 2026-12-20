const test = require('node:test');
const assert = require('node:assert/strict');
const { getMigrations, getCreateStatements } = require('../src/database/schema');

for (const dialect of ['sqlite', 'mysql', 'postgres']) {
  test(`the ${dialect} schema stores first-response SLA timestamps`, () => {
    const create = getCreateStatements(dialect).find(sql => sql.includes('CREATE TABLE IF NOT EXISTS tickets'));
    assert.match(create, /first_response_at/);
    assert.match(create, /sla_breached_at/);
    const migrations = getMigrations(dialect);
    assert.ok(migrations.some(m => m.table === 'tickets' && m.column === 'first_response_at'));
    assert.ok(migrations.some(m => m.table === 'tickets' && m.column === 'sla_breached_at'));
  });
}
