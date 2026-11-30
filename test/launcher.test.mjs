import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderConsole } from '../src/console-view.mjs';

const launcher = await readFile(new URL('../tools/start-local.bat', import.meta.url), 'utf8');

test('launcher reuses only the current Aleph world and identifies a previous console', () => {
  const marker = 'aleph-build-room-portal-v2';
  assert.ok(renderConsole(null, []).includes(marker));
  assert.equal(launcher.split(marker).length - 1, 2, 'both reuse and readiness checks must recognize the current page');
  const probe = launcher.split(/\r?\n/u).find(line => line.includes('exit 10'));
  assert.ok(probe);
  const current = probe.indexOf(`'${marker}'){exit 10}`);
  const stale = probe.indexOf("'Consola de recursos|Mapa del mundo Aleph|aleph-build-three-room-v1'){exit 12}");
  assert.ok(current >= 0 && stale > current, 'current build must win before old world titles');
  assert.match(probe, /exit 11\}catch\{exit 0\}/);
  assert.doesNotMatch(launcher, /taskkill|Stop-Process/i);
  assert.match(launcher, /Consola de recursos/);
  assert.match(launcher, /Mapa del mundo Aleph/);
  assert.match(launcher, /previous Aleph|versi[oó]n anterior/i);
});
