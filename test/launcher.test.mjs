import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderConsole } from '../src/console-view.mjs';

const launcher = await readFile(new URL('../tools/start-local.bat', import.meta.url), 'utf8');

test('launcher reuses only the current Aleph world and identifies a previous console', () => {
  const marker = 'aleph-build-three-room-v1';
  assert.match(renderConsole(null, []), /aleph-build-three-room-v1/);
  assert.equal(launcher.split(marker).length - 1, 2, 'both reuse and readiness checks must recognize the current page');
  assert.match(launcher, /Consola de recursos/);
  assert.match(launcher, /Mapa del mundo Aleph/);
  assert.match(launcher, /previous Aleph|versi[oó]n anterior/i);
});
