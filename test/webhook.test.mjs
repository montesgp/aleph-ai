import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { request } from 'node:http';
import { createWebhookServer } from '../src/webhook.mjs';

const secret = 'private-app-secret';
const token = 'private-verify-token';
const path = '/webhooks/instagram';
const envelope = { object: 'instagram', entry: [{ id: 'account', messaging: [{ sender: { id: 'sender' }, message: { text: 'hello' } }], changes: [{ field: 'comments', value: { id: 'comment' } }] }] };

async function fixture(onEvent = async () => {}) {
  const server = createWebhookServer({ verifyToken: token, appSecret: secret, onEvent });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, send: (url, method = 'GET', body, headers = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: server.address().port, path: url, method, headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString(), type: response.headers['content-type'] }));
    });
    req.on('error', reject);
    req.end(body);
  }) };
}
const close = server => new Promise(resolve => server.close(resolve));
const signature = body => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

test('configuration fails closed and server does not listen until caller binds it', () => {
  for (const options of [{ verifyToken: '', appSecret: secret, onEvent() {} }, { verifyToken: token, appSecret: '', onEvent() {} }, { verifyToken: token, appSecret: secret }]) assert.throws(() => createWebhookServer(options), TypeError);
  assert.equal(createWebhookServer({ verifyToken: token, appSecret: secret, onEvent() {} }).listening, false);
});

test('challenge accepts exact token, mode and challenge, rejecting other requests without callback', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  const good = await send(`${path}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=12345`);
  assert.equal(good.status, 200); assert.equal(good.body, '12345'); assert.match(good.type, /^text\/plain\b/);
  for (const url of [`${path}?hub.mode=unsubscribe&hub.verify_token=${token}&hub.challenge=12345`, `${path}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345`, `${path}?hub.mode=subscribe&hub.verify_token=${token}`]) {
    const result = await send(url);
    assert.equal(result.status, 403); assert.equal(result.body, 'Forbidden');
  }
  assert.equal(calls, 0);
});

test('POST authenticates exact raw bytes before delivering parsed Instagram envelope', async t => {
  const received = [];
  const { server, send } = await fixture(value => { received.push(value); });
  t.after(() => close(server));
  const body = Buffer.from(JSON.stringify(envelope));
  const good = await send(path, 'POST', body, { 'X-Hub-Signature-256': signature(body) });
  assert.equal(good.status, 200); assert.equal(good.body, 'OK');
  assert.deepEqual(received, [envelope]);
  for (const headers of [{}, { 'X-Hub-Signature-256': signature(Buffer.from('different')) }]) {
    const result = await send(path, 'POST', body, headers);
    assert.equal(result.status, 403); assert.equal(result.body, 'Forbidden');
  }
  assert.deepEqual(received, [envelope]);
});

test('oversized signed POST is rejected before JSON parsing and callback', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  const body = Buffer.alloc(1024 * 1024 + 1, 32);
  const result = await send(path, 'POST', body, { 'X-Hub-Signature-256': signature(body) });
  assert.equal(result.status, 413); assert.equal(result.body, 'Payload Too Large'); assert.equal(calls, 0);
});

test('signed invalid JSON and invalid envelope shape return 400 without callback', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  for (const body of ['{', '{}', '{"object":"instagram","entry":[]}', '{"object":"wrong","entry":[{}]}']) {
    const result = await send(path, 'POST', body, { 'X-Hub-Signature-256': signature(body) });
    assert.equal(result.status, 400); assert.equal(result.body, 'Bad Request');
  }
  assert.equal(calls, 0);
});

test('callback errors return generic 503 without exposing details', async t => {
  const { server, send } = await fixture(() => { throw new Error('private-app-secret body detail'); });
  t.after(() => close(server));
  const body = JSON.stringify(envelope);
  const result = await send(path, 'POST', body, { 'X-Hub-Signature-256': signature(body) });
  assert.equal(result.status, 503); assert.equal(result.body, 'Service Unavailable');
});

test('unknown routes return 404 and unsupported method on webhook returns 405', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  for (const [url, method, status, body] of [['/other', 'GET', 404, 'Not Found'], [path, 'PUT', 405, 'Method Not Allowed']]) {
    const result = await send(url, method);
    assert.equal(result.status, status); assert.equal(result.body, body);
  }
  assert.equal(calls, 0);
});
