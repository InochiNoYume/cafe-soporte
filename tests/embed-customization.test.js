const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { panelEmbed, panelAttributionEmbed, ticketOpenedEmbed, ticketAnswersEmbed, parseColor } = require('../src/utils/embeds');

function client(config = {}) {
  return {
    config: { mainColor: '#D98BB8', ...config },
    t: key => ({
      'embeds.panel.title': 'Default panel',
      'embeds.panel.description': 'Default description',
      'embeds.panel.footer': 'Default footer',
      'embeds.ticketOpened.title': 'Solicitud recibida',
      'embeds.ticketOpened.description': 'Hola {user}. Gracias por abrir un ticket.\\nEspera pacientemente en este canal.\\n\\n**Tipo:** {type}\\n**Prioridad:** {priority}',
    })[key] ?? key,
  };
}

test('panel embed uses configured title, description, footer and color', () => {
  const embed = panelEmbed(client({
    embedText: { panelTitle: 'Centro de ayuda', panelDescription: 'Abre tu consulta', panelFooter: 'Cafetería Humilde' },
    embedColors: { panel: '#F2B857' },
  })).toJSON();

  assert.equal(embed.title, 'Centro de ayuda');
  assert.ok(embed.description.includes('Abre tu consulta'));
  assert.ok(embed.footer.text.startsWith('Cafetería Humilde'));
  assert.equal(embed.fields.some(field => field.name === '◇  MOTOR DE TICKETS'), false);
  assert.equal(embed.color, 0xF2B857);
});

test('panel attribution is a separate embed and preserves both required MSK links', () => {
  const embed = panelAttributionEmbed(client()).toJSON();
  assert.equal(embed.title, 'Motor de tickets');
  assert.match(embed.description, /MSK Ticket Bot by MSK Scripts/);
  assert.match(embed.fields[0].value, /\]\(https:\/\/github\.com\/MSK-Scripts\/discord_ticketbot\)/);
  assert.match(embed.fields[1].value, /\]\(https:\/\/www\.msk-scripts\.de\/ticketbot\)/);
});

test('panel lists the configured request types and explains staff waiting and administration routing', () => {
  const ticketTypes = [
    { codeName: 'consulta_general', name: 'Consulta general', description: 'Dudas y preguntas.' },
    { codeName: 'reclamo', name: 'Reclamo', description: 'Inconformidades.' },
    { codeName: 'problemas_usuarios', name: 'Problemas con usuarios', description: 'Reportes de usuarios.' },
    { codeName: 'soporte_tecnico', name: 'Soporte técnico', description: 'Errores y fallos.' },
    { codeName: 'sugerencia', name: 'Sugerencia', description: 'Ideas para la comunidad.' },
    { codeName: 'apelacion', name: 'Apelación', description: 'Revisión de sanciones.' },
    { codeName: 'hablar_administracion', name: 'Hablar con Administración', description: 'Gestiones y permisos.' },
    { codeName: 'reclamar_recompensas', name: 'Reclamar Recompensas', description: 'Incluye el ID o enlace del mensaje del premio.' },
    { codeName: 'otro_motivo', name: 'Otro motivo', description: 'Cualquier otro asunto.' },
  ];
  const embed = panelEmbed(client({ ticketTypes })).toJSON();
  for (const type of ticketTypes) {
    assert.ok(embed.fields.some(field => field.name.includes(type.name)), type.name);
    assert.ok(embed.fields.some(field => field.value.includes(type.description)), type.description);
  }
  const process = embed.fields.find(field => field.name === 'PROCESO DE ATENCIÓN');
  assert.match(process.value, /Espera pacientemente/);
  assert.match(process.value, /Supervisor o Administrador/);
});

test('default panel distinguishes the Café Soporte bot from Cafetería Humilde server', () => {
  const embed = panelEmbed(client()).toJSON();
  assert.equal(embed.author.name, 'CAFETERÍA HUMILDE  /  CENTRO DE ATENCIÓN');
  assert.match(embed.footer.text, /CAFETERÍA HUMILDE/);
});

test('all bot source and locale strings avoid emoji pictographs', () => {
  const emojiPattern = new RegExp('\\p{Extended_Pictographic}', 'u');
  const srcDir = path.join(__dirname, '..', 'src');
  const localeDir = path.join(__dirname, '..', 'locales');
  const collectFiles = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? collectFiles(fullPath) : [fullPath];
  });
  const files = [
    ...collectFiles(srcDir).filter(file => ['.js', '.jsx', '.json'].some(extension => file.endsWith(extension))),
    ...fs.readdirSync(localeDir).filter(file => file.endsWith('.json')).map(file => path.join(localeDir, file)),
  ];
  for (const file of files) {
    const relative = path.relative(path.join(__dirname, '..'), file);
    if (relative === 'src/commands/priority.js' || relative === 'src/utils/embeds.js' || relative === 'src/utils/ticketActions.js') continue;
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, emojiPattern, `${relative} must use typographic symbols instead of emoji`);
  }
});

test('emoji decorations are limited to dropdown menu options', () => {
  const files = [
    '../src/utils/panel.js',
    '../src/components/buttons/notifyToggle.js',
    '../src/components/menus/panelSelect.js',
  ];
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    assert.equal(source.includes('.setEmoji('), false, `${file} must not attach emoji decorations`);
  }
  const typeOptions = fs.readFileSync(path.join(__dirname, '../src/utils/typeOption.js'), 'utf8');
  const ticketActions = fs.readFileSync(path.join(__dirname, '../src/utils/ticketActions.js'), 'utf8');
  assert.match(typeOptions, /TYPE_EMOJI/);
  assert.match(ticketActions, /ACTION_EMOJI/);
  assert.match(ticketActions, /emoji: menuEmoji\('reopen'\)/);
});

test('ticket opened embed expands configured variables and uses its custom color', () => {
  const embed = ticketOpenedEmbed(client({
    embedText: {
      ticketOpenedTitle: 'Solicitud #{count}',
      ticketOpenedDescription: 'Hola {user}, tipo {type}, prioridad {priority}',
      ticketOpenedFooter: 'Caso {count} · {type}',
    },
    embedColors: { ticketOpened: '#6E473B' },
  }), {
    user: { id: '123456789012345678', username: 'Ino' },
    ticketType: { name: 'Soporte', color: '', questions: [], customDescription: '' },
    priority: 'high',
    count: 7,
    answers: [],
  }).toJSON();

  assert.equal(embed.title, 'Solicitud #7');
  assert.match(embed.description, /<@123456789012345678>/);
  assert.match(embed.description, /Soporte/);
  assert.equal(embed.footer.text, 'SOLICITUD #7');
  assert.deepEqual(embed.fields ?? [], [], 'opening embed must not duplicate live ticket state');
  assert.equal(embed.color, 0x6E473B);
});

test('embed colors outside the approved Café Soporte palette fall back safely', () => {
  assert.equal(parseColor('#654321'), 0xB86B2B);
  assert.equal(parseColor('#F2B857'), 0xF2B857);
});

test('ticket welcome keeps the greeting simple and includes form answers without a second embed', () => {
  const questions = Array.from({ length: 5 }, (_, index) => ({ label: `Pregunta ${index + 1}` }));
  const answers = Array.from({ length: 5 }, (_, index) => `Respuesta ${index + 1}`);
  const embed = ticketOpenedEmbed(client(), {
    user: { id: '123456789012345678', username: 'Ino' },
    ticketType: { name: 'Consulta general', color: '#B86B2B', questions, customDescription: 'Espera pacientemente a que el equipo te atienda.' },
    priority: 'medium',
    count: 12,
    answers,
  }).toJSON();

  assert.equal(embed.title, 'Solicitud recibida · #12');
  assert.match(embed.description, /Hola <@123456789012345678>/);
  assert.match(embed.description, /Espera pacientemente/);
  assert.equal(embed.fields.length, 5);
  assert.equal(embed.fields[0].name, 'Pregunta 1');
  assert.equal(embed.fields[4].value, 'Respuesta 5');
  assert.ok(!embed.description.includes('Prioridad'));
});

test('ticket welcome respects Discord aggregate embed character limits with long answers', () => {
  const questions = Array.from({ length: 5 }, (_, index) => ({ label: `Pregunta ${index + 1}` }));
  const answers = Array.from({ length: 5 }, () => 'x'.repeat(1024));
  const embed = ticketOpenedEmbed(client(), {
    user: { id: '123456789012345678', username: 'Ino' },
    ticketType: { name: 'Formulario', color: '#B86B2B', questions },
    priority: 'medium',
    count: 42,
    answers,
  }).toJSON();
  const total = (embed.title?.length ?? 0) +
    (embed.description?.length ?? 0) +
    (embed.fields ?? []).reduce((sum, field) => sum + field.name.length + field.value.length, 0) +
    (embed.footer?.text?.length ?? 0);
  assert.ok(total <= 5800, `welcome embed used ${total} characters`);
});

test('long ticket answers are kept in a separate embed below Discord character limits', () => {
  const questions = Array.from({ length: 5 }, (_, i) => ({
    label: `Pregunta ${i + 1}`,
  }));
  const answers = Array.from({ length: 5 }, () => 'x'.repeat(1024));
  const embed = ticketAnswersEmbed(client(), {
    ticketType: { name: 'Formulario', color: '#B86B2B', questions },
    answers,
    count: 42,
  }).toJSON();

  const total = (embed.title?.length ?? 0) +
    (embed.description?.length ?? 0) +
    (embed.fields ?? []).reduce((sum, field) => sum + field.name.length + field.value.length, 0) +
    (embed.footer?.text?.length ?? 0);
  assert.equal(embed.fields.length, 5);
  assert.equal(embed.fields[0].value.length, 1024);
  assert.ok(total <= 6000, `answer embed used ${total} characters`);
});
