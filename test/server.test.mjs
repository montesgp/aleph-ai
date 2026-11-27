import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../src/server.mjs';

async function local(t) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path = '/', fields, headers = {}) => {
    if (headers.host) return new Promise((resolve, reject) => {
      const body = fields === undefined ? '' : new URLSearchParams(fields).toString();
      const wire = http.request(base + path, { method: fields === undefined ? 'GET' : 'POST', headers: {
        ...(fields === undefined ? {} : { 'content-type': 'application/x-www-form-urlencoded' }), ...headers,
      } }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString() }));
      });
      wire.on('error', reject);
      wire.end(body);
    });
    const response = await fetch(base + path, fields === undefined ? { headers } : {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(fields),
    });
    return { status: response.status, body: await response.text() };
  };
}

test('local simulation editor renders and emits only simulated outbound messages', async t => {
  const request = await local(t);
  const home = await request();
  assert.equal(home.status, 200);
  assert.match(home.body, /SIMULACIÓN/);
  assert.match(home.body, /no se envía nada a Instagram/i);
  assert.match(home.body, /Estado de integraciones/);
  assert.match(home.body, /Meta: no conectada/);
  assert.match(home.body, /Webhook: no activo/);
  assert.match(home.body, /IA: no requerida para palabras clave exactas/);
  for (const name of ['videoId', 'keyword', 'resource', 'kind', 'id', 'text']) assert.match(home.body, new RegExp(`name="${name}"`));
  const config = await request('/configure', { videoId: 'v1', keyword: 'Security', resource: 'https://example.org/guia' });
  assert.equal(config.status, 200);
  assert.match(config.body, /Security/);
  const comment = await request('/simulate', { kind: 'comment', id: 'c1', videoId: 'v1', text: 'security!' });
  assert.equal(comment.status, 200);
  assert.match(comment.body, /Enviado en simulación/);
  assert.match(comment.body, /Pídeme el recurso/);
  const dm = await request('/simulate', { kind: 'dm', id: 'd1', videoId: 'v1', text: 'security' });
  assert.equal(dm.status, 200);
  assert.match(dm.body, /Aquí tienes el recurso: https:\/\/example.org\/guia/);
  assert.match(dm.body, /¿A qué te dedicas\?/);
  const duplicate = await request('/simulate', { kind: 'dm', id: 'd1', videoId: 'v1', text: 'security' });
  assert.equal(duplicate.status, 200);
  assert.match(duplicate.body, /Duplicado/);
  assert.equal((duplicate.body.match(/Aquí tienes el recurso:/g) || []).length, 1);
  const ignored = await request('/simulate', { kind: 'comment', id: 'c2', videoId: 'other', text: 'security' });
  assert.equal(ignored.status, 200);
  assert.match(ignored.body, /Ignorado/);
  assert.equal((ignored.body.match(/Pídeme el recurso/g) || []).length, 1);
});

test('invalid forms and oversized bodies return 400 without modifying campaign or outbound timeline', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', { videoId: 'v', keyword: 'security', resource: 'guide' })).status, 200);
  assert.equal((await request('/simulate', { kind: 'dm', id: 'ok', videoId: 'v', text: 'security' })).status, 200);
  for (const [path, fields] of [
    ['/configure', { videoId: 'changed', keyword: ' ', resource: 'other' }],
    ['/simulate', { kind: 'comment', id: 'bad', videoId: '', text: 'security' }],
    ['/simulate', { kind: 'unknown', id: 'bad', videoId: 'v', text: 'security' }],
    ['/simulate', { kind: 'dm', id: 'bad', videoId: 'v', text: '' }],
    ['/simulate', { kind: 'dm', id: 'bad', videoId: 'v', text: 'x'.repeat(20000) }],
    ['/configure', { videoId: 'other', keyword: 'security', resource: 'guide', unexpected: 'field' }],
  ]) {
    const result = await request(path, fields);
    assert.equal(result.status, 400);
    assert.match(result.body, /Solicitud inválida/);
    const after = await request();
    assert.equal(after.status, 200);
    assert.match(after.body, /value="v"/);
    assert.doesNotMatch(after.body, /value="changed"/);
    assert.equal((after.body.match(/Aquí tienes el recurso:/g) || []).length, 1);
  }
  assert.equal((await request('/missing', {})).status, 404);
});

test('cross-origin POST and hostile Host are forbidden without changing campaign or outbound messages', async t => {
  const request = await local(t);
  const campaign = { videoId: 'v', keyword: 'security', resource: 'guide' };
  assert.equal((await request('/configure', campaign)).status, 200);
  assert.equal((await request('/simulate', { kind: 'dm', id: 'ok', videoId: 'v', text: 'security' })).status, 200);
  const before = await request();
  assert.equal(before.status, 200);
  for (const [path, fields, headers] of [
    ['/configure', { ...campaign, resource: 'hijacked' }, { origin: 'https://evil.example' }],
    ['/simulate', { kind: 'dm', id: 'attack', videoId: 'v', text: 'security' }, { origin: 'https://evil.example' }],
    ['/configure', { ...campaign, resource: 'hijacked' }, { host: 'evil.example' }],
    ['/simulate', { kind: 'dm', id: 'attack', videoId: 'v', text: 'security' }, { host: 'evil.example' }],
  ]) {
    const rejected = await request(path, fields, headers);
    assert.equal(rejected.status, 403, `${path}: ${JSON.stringify(headers)}`);
    assert.equal((await request()).body, before.body);
  }
  const hostileGet = await request('/', undefined, { host: 'evil.example' });
  assert.equal(hostileGet.status, 403);
  const allowed = await request('/simulate', { kind: 'dm', id: 'next', videoId: 'v', text: 'security' });
  assert.equal(allowed.status, 200);
  assert.equal((allowed.body.match(/Aquí tienes el recurso:/g) || []).length, 2);
});

test('DM with a different campaign video is rejected without an outbound message', async t => {
  const request = await local(t);
  await request('/configure', { videoId: 'video-a', keyword: 'security', resource: 'only-video-a' });
  const before = (await request()).body;
  const result = await request('/simulate', { kind: 'dm', id: 'dm-b', videoId: 'video-b', text: 'security' });
  assert.equal(result.status, 400);
  assert.equal((await request()).body, before);
});

test('all user-supplied configuration, event IDs and messages are HTML-escaped', async t => {
  const request = await local(t);
  const marker = '<script>alert("x")</script>';
  assert.equal((await request('/configure', { videoId: `v${marker}`, keyword: `security${marker}`, resource: marker })).status, 200);
  const shown = await request('/simulate', { kind: 'dm', id: marker, videoId: `v${marker}`, text: `security${marker}` });
  assert.equal(shown.status, 200);
  assert.doesNotMatch(shown.body, /<script>/);
  assert.match(shown.body, /&lt;script&gt;/);
  assert.match(shown.body, /&quot;x&quot;/);
  const after = await request();
  assert.doesNotMatch(after.body, /<script>/);
  assert.match(after.body, /&lt;script&gt;/);
});
