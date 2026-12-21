const test = require('node:test');
const assert = require('node:assert/strict');
const { REQUIRED, OPTIONAL } = require('../src/utils/permissionCheck');

test('the ticket bot requests only the permissions it actually uses', () => {
  const names = REQUIRED.map(([name]) => name);
  assert.ok(names.includes('ManageRoles'));
  assert.ok(names.includes('ManageChannels'));
  assert.ok(!names.includes('ManageMessages'));
  assert.ok(!names.includes('ManageWebhooks'));
  assert.deepEqual(OPTIONAL, []);
});
