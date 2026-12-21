const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQuestionsModal } = require('../src/components/buttons/openTicket');

function question(required) {
  return {
    codeName: 'support',
    name: 'Soporte',
    questions: [{
      label: 'Describe tu consulta',
      placeholder: 'Incluye los detalles importantes',
      style: 'PARAGRAPH',
      minLength: 0,
      maxLength: 800,
      required,
    }],
  };
}

test('ticket question modal keeps required fields required', () => {
  const modal = buildQuestionsModal(question(true)).toJSON();
  const field = modal.components[0].components[0];
  assert.equal(field.required, true);
  assert.equal(field.max_length, 800);
  assert.equal(field.style, 2);
});

test('ticket question modal allows explicitly optional fields', () => {
  const modal = buildQuestionsModal(question(false)).toJSON();
  const field = modal.components[0].components[0];
  assert.equal(field.required, false);
});

test('ticket question modal caps answer length at the embed-safe limit', () => {
  const config = question(true);
  config.questions[0].maxLength = 4000;
  const modal = buildQuestionsModal(config).toJSON();
  assert.equal(modal.components[0].components[0].max_length, 1024);
});
