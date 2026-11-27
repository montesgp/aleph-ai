import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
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

async function isolatedRequest(raw, expectedStatus, expectedBody) {
  const script = `import { createWebhookServer } from './src/webhook.mjs';
import { connect } from 'node:net';
const server = createWebhookServer({verifyToken:'private-verify-token',appSecret:'private-app-secret',onEvent(){console.log('CALLBACK')}});
server.listen(0,'127.0.0.1', () => {
  const socket = connect(server.address().port,'127.0.0.1');
  socket.on('connect', () => socket.write(Buffer.from(process.argv[1], 'base64')));
  let response = '';
  socket.on('data', chunk => response += chunk);
  socket.on('data', () => { if (response.includes('\\r\\n\\r\\n')) { console.log(response); socket.destroy(); server.close(); } });
});`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script, Buffer.from(raw).toString('base64')], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; let error = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { error += chunk; });
  const exit = await Promise.race([
    new Promise(resolve => child.on('exit', resolve)),
    new Promise((_, reject) => setTimeout(() => { child.kill(); reject(new Error('HTTP request hung')); }, 2000)),
  ]);
  assert.equal(exit, 0, error);
  assert.doesNotMatch(output, /CALLBACK/);
  assert.match(output, new RegExp(`HTTP/1\\.1 ${expectedStatus}\\b`));
  assert.ok(output.includes(`\r\n\r\n${Buffer.byteLength(expectedBody).toString(16)}\r\n${expectedBody}\r\n0\r\n`), output);
}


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

test('oversized chunked POST without Content-Length returns 413 before callback', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  const body = Buffer.alloc(1024 * 1024 + 1, 32);
  const result = await send(path, 'POST', body, { 'Transfer-Encoding': 'chunked' });
  assert.equal(result.status, 413);
  assert.equal(result.body, 'Payload Too Large');
  assert.equal(calls, 0);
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

test('malformed request URL returns 400 without callback or server crash', async () => {
  await isolatedRequest('GET http://[ HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n', 400, 'Bad Request');
});

test('duplicate challenge parameters fail closed without callback', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  const base = `${path}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=12345`;
  for (const duplicate of ['hub.mode=subscribe', `hub.verify_token=${token}`, 'hub.challenge=12345']) {
    const result = await send(`${base}&${duplicate}`);
    assert.equal(result.status, 403); assert.equal(result.body, 'Forbidden');
  }
  assert.equal(calls, 0);
});

test('signed null nested events are rejected before callback', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  for (const field of ['messaging', 'changes']) {
    const body = JSON.stringify({ object: 'instagram', entry: [{ id: 'account', [field]: [null] }] });
    const result = await send(path, 'POST', body, { 'X-Hub-Signature-256': signature(body) });
    assert.equal(result.status, 400); assert.equal(result.body, 'Bad Request');
  }
  assert.equal(calls, 0);
});

test('signed empty nested messaging and changes events return 400 without callback', async t => {
  let calls = 0;
  const { server, send } = await fixture(() => { calls++; });
  t.after(() => close(server));
  for (const field of ['messaging', 'changes']) {
    const body = JSON.stringify({ object: 'instagram', entry: [{ id: 'account', [field]: [{}] }] });
    const result = await send(path, 'POST', body, { 'X-Hub-Signature-256': signature(body) });
    assert.equal(result.status, 400); assert.equal(result.body, 'Bad Request');
  }
  assert.equal(calls, 0);
});

test('oversized declared content length returns 413 before body arrives', async () => {
  await isolatedRequest(`POST ${path} HTTP/1.1\r\nHost: localhost\r\nContent-Length: 1048577\r\nConnection: close\r\n\r\n`, 413, 'Payload Too Large');
});

test('aborted body does not crash server or deliver an event', async () => {
  const script = `import { createWebhookServer } from './src/webhook.mjs';
import { connect } from 'node:net';
import { request } from 'node:http';
let calls=0;
const server=createWebhookServer({verifyToken:'private-verify-token',appSecret:'private-app-secret',onEvent(){calls++}});
server.listen(0,'127.0.0.1', () => {
 const socket=connect(server.address().port,'127.0.0.1',()=>{socket.write('POST /webhooks/instagram HTTP/1.1\\r\\nHost: localhost\\r\\nContent-Length: 100\\r\\n\\r\\nx'); socket.destroy();
 setTimeout(() => {const req=request({host:'127.0.0.1',port:server.address().port,path:'/webhooks/instagram',method:'GET'},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>{console.log(res.statusCode,body,calls);server.close()})});req.end()},50);
 });
});`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; let error = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { error += chunk; });
  const exit = await Promise.race([new Promise(resolve => child.on('exit', resolve)), new Promise((_, reject) => setTimeout(() => { child.kill(); reject(new Error('aborted request hung')); }, 2000))]);
  assert.equal(exit, 0, error);
  assert.match(output, /403 Forbidden 0/);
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
