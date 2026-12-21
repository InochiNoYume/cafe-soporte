#!/usr/bin/env node
'use strict';

/**
 * Café Soporte — menu diagnostics
 *
 * Checks every menu module for syntax/load/export problems and then runs the
 * complete automated test suite under a hard timeout. A timeout is reported as
 * a possible hang instead of leaving CI or a local terminal waiting forever.
 *
 * Usage:
 *   npm run check:menus
 *   MENU_TEST_TIMEOUT_MS=180000 npm run check:menus
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MENU_DIR = path.join(ROOT, 'src', 'components', 'menus');
const TEST_DIR = path.join(ROOT, 'tests');
const TEST_TIMEOUT_MS = Number(process.env.MENU_TEST_TIMEOUT_MS || 120_000);
let failed = false;

function report(ok, label, detail = '') {
  const status = ok ? 'PASS' : 'FAIL';
  process.stdout.write(`[${status}] ${label}${detail ? ` — ${detail}` : ''}\n`);
  if (!ok) failed = true;
}

function walkJs(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return walkJs(fullPath);
    return entry.isFile() && entry.name.endsWith('.js') ? [fullPath] : [];
  });
}

const menuFiles = walkJs(MENU_DIR).sort();
if (menuFiles.length === 0) {
  report(false, 'Menús encontrados', 'No se encontraron archivos JS en src/components/menus');
  process.exitCode = 1;
  process.exit();
}

const seenIds = new Map();
for (const file of menuFiles) {
  const relative = path.relative(ROOT, file);
  const syntax = spawnSync(process.execPath, ['--check', file], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 10_000,
  });
  report(syntax.status === 0, `Sintaxis ${relative}`, (syntax.stderr || syntax.stdout || '').trim());

  try {
    // Loading the module catches missing dependencies and initialization errors.
    const resolved = require.resolve(file);
    delete require.cache[resolved];
    const menu = require(resolved);
    const valid = menu && typeof menu.customId === 'string' &&
      menu.customId.length > 0 && typeof menu.execute === 'function';
    report(valid, `Handler ${relative}`, valid ? menu.customId : 'Debe exportar customId y execute()');

    if (valid) {
      const previous = seenIds.get(menu.customId);
      report(!previous, `customId único: ${menu.customId}`, previous ? `también aparece en ${previous}` : relative);
      if (!previous) seenIds.set(menu.customId, relative);
    }
  } catch (error) {
    report(false, `Carga ${relative}`, error.stack || error.message);
  }
}

const testFiles = walkJs(TEST_DIR).filter(file => file.endsWith('.test.js')).sort();
report(testFiles.length > 0, 'Archivos de prueba encontrados', String(testFiles.length));

if (!failed) {
  process.stdout.write(`\nEjecutando ${testFiles.length} archivos de prueba (límite: ${TEST_TIMEOUT_MS} ms)…\n`);
  const result = spawnSync(process.execPath, ['--test', ...testFiles], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: TEST_TIMEOUT_MS,
    maxBuffer: 20 * 1024 * 1024,
    env: process.env,
  });

  if (result.error?.code === 'ETIMEDOUT') {
    report(false, 'Suite de pruebas', `se quedó ejecutando más de ${TEST_TIMEOUT_MS} ms; posible bloqueo`);
  } else {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    report(result.status === 0, 'Suite de pruebas', result.status === 0 ? 'todas terminaron correctamente' : `código de salida ${result.status}`);
  }
}

if (failed) {
  process.stderr.write('\nDiagnóstico fallido. Revisa el primer error indicado arriba.\n');
  process.exitCode = 1;
} else {
  process.stdout.write('\nDiagnóstico completado: módulos de menú cargados y pruebas finalizadas sin timeout.\n');
}
