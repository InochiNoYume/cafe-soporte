/**
 * The dashboard creates ticket types with description '', and Discord rejects
 * an empty option description. typeOption must leave it out instead of
 * breaking every type picker.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { StringSelectMenuBuilder } = require('discord.js');
const { typeOption } = require('../src/utils/typeOption');

const base = { name: 'Support', codeName: 'support' };

for (const description of ['', '   ', undefined, null]) {
  test(`a type with description ${JSON.stringify(description)} builds a valid menu`, () => {
    const option = typeOption({ ...base, description });
    assert.equal(option.data.description, undefined);
    const menu = new StringSelectMenuBuilder().setCustomId('x').addOptions(option);
    assert.doesNotThrow(() => menu.toJSON());
  });
}

test('a description is kept and cut to 100 characters', () => {
  assert.equal(typeOption({ ...base, description: 'Help with scripts' }).data.description, 'Help with scripts');
  assert.equal(typeOption({ ...base, description: 'x'.repeat(150) }).data.description.length, 100);
});

test('label, value and configured ticket-type emojis are set', () => {
  const fallback = typeOption({ name: 'Order', codeName: 'order' }).data;
  const support = typeOption({ name: 'Support', codeName: 'support' }).data;
  const report = typeOption({ name: 'Report', codeName: 'report' }).data;
  const request = typeOption({ name: 'Request', codeName: 'request' }).data;
  assert.equal(fallback.label, 'Order');
  assert.equal(fallback.value, 'order');
  assert.equal(fallback.emoji.name, String.fromCodePoint(0x2795));
  assert.equal(support.emoji.name, String.fromCodePoint(0x2754));
  assert.equal(report.emoji.name, String.fromCodePoint(0x2755));
  assert.equal(request.emoji.name, String.fromCodePoint(0x2795));
  assert.equal(typeOption({ name: 'Consulta general', codeName: 'consulta_general' }).data.emoji.name, '📩');
  assert.equal(typeOption({ name: 'Reclamo', codeName: 'reclamo' }).data.emoji.name, '⚠️');
  assert.equal(typeOption({ name: 'Problemas con usuarios', codeName: 'problemas_usuarios' }).data.emoji.name, '👤');
  assert.equal(typeOption({ name: 'Soporte técnico', codeName: 'soporte_tecnico' }).data.emoji.name, '🛠️');
  assert.equal(typeOption({ name: 'Sugerencia', codeName: 'sugerencia' }).data.emoji.name, '💡');
  assert.equal(typeOption({ name: 'Apelación', codeName: 'apelacion' }).data.emoji.name, '🔒');
  assert.equal(typeOption({ name: 'Hablar con Administración', codeName: 'hablar_administracion' }).data.emoji.name, '📋');
  assert.equal(typeOption({ name: 'Reclamar Recompensas', codeName: 'reclamar_recompensas' }).data.emoji.name, '💖');
  assert.equal(typeOption({ name: 'Otro motivo', codeName: 'otro_motivo' }).data.emoji.name, '📌');
});
