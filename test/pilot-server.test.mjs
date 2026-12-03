import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createPilotServer } from '../src/pilot-server.mjs';

test('pilot exposes only a data-free health endpoint, not simulation or Instagram routes', async t => {
  const server = createPilotServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const [path, init, status, body] of [
    ['/health', {}, 200, 'OK'],
    ['/', {}, 404, 'Not Found'],
    ['/webhooks/instagram', { method: 'POST', body: '{}' }, 404, 'Not Found'],
  ]) {
    const response = await fetch(`${origin}${path}`, init);
    assert.equal(response.status, status);
    assert.equal(await response.text(), body);
    assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('pilot entrypoint refuses an invalid port without opening a listener', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/pilot-start.mjs', import.meta.url))], {
    env: { ...process.env, PORT: 'invalid' }, encoding: 'utf8', timeout: 3000,
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'Invalid PORT\n');
});
