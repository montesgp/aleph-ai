import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyChallenge, verifySignature, createMetaConnector } from '../src/meta.mjs';

const config = { accessToken: 'private-token', accountId: '178900', apiVersion: 'v24.0' };

test('challenge verifies exact token and mode without exposing mismatch', () => {
  assert.equal(verifyChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'secret', 'hub.challenge': '123' }, 'secret'), '123');
  for (const query of [{ 'hub.mode': 'unsubscribe', 'hub.verify_token': 'secret', 'hub.challenge': '123' }, { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '123' }, { 'hub.mode': 'subscribe', 'hub.verify_token': 'secret' }]) assert.equal(verifyChallenge(query, 'secret'), null);
  assert.equal(verifyChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': '', 'hub.challenge': '123' }, ''), null);
});

test('signature authenticates exact raw bytes only', () => {
  const raw = Buffer.from([0, 255, 10, 65]);
  const header = `sha256=${createHmac('sha256', 'private-secret').update(raw).digest('hex')}`;
  assert.equal(verifySignature(raw, header, 'private-secret'), true);
  assert.equal(verifySignature(Buffer.from([0, 254, 10, 65]), header, 'private-secret'), false);
  assert.equal(verifySignature(raw, header.toUpperCase(), 'private-secret'), false);
  assert.equal(verifySignature(raw, header, ''), false);
  assert.equal(verifySignature('text', header, 'private-secret'), false);
});

test('official reply and sender-addressed DM use authorization header and exact payloads', async () => {
  const calls = [];
  const connector = createMetaConnector({ ...config, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    assert.ok(options.signal instanceof AbortSignal);
    return { ok: true, json: async () => ({ id: 'remote-id' }) };
  } });
  assert.deepEqual(await connector.sendCommentReply({ commentId: 'comment-1', text: 'Reply' }), { id: 'remote-id' });
  assert.deepEqual(await connector.sendDirectMessage({ recipientId: 'sender-2', text: 'Hello' }), { id: 'remote-id' });
  assert.deepEqual(calls.map(({ url, options }) => ({ url, method: options.method, headers: options.headers, body: JSON.parse(options.body) })), [
    { url: 'https://graph.instagram.com/v24.0/comment-1/replies', method: 'POST', headers: { Authorization: 'Bearer private-token', 'Content-Type': 'application/json' }, body: { message: 'Reply' } },
    { url: 'https://graph.instagram.com/v24.0/178900/messages', method: 'POST', headers: { Authorization: 'Bearer private-token', 'Content-Type': 'application/json' }, body: { recipient: { id: 'sender-2' }, message: { text: 'Hello' } } },
  ]);
});

test('S1/S2 Unified login routes private, public and ordinary messages through graph.facebook.com', async () => {
  const calls = [];
  const connector = createMetaConnector({ ...config, loginMethod: 'unified', fetchImpl: async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, method: options.method, headers: options.headers, body });
    return { ok: true, json: async () => body.recipient?.comment_id
      ? { recipient_id: 'igsid-1', message_id: 'mid-1' } : { id: 'remote-id' } };
  } });
  assert.deepEqual(await connector.sendPrivateReply({ commentId: 'comment-1', text: 'Resource' }), { recipient_id: 'igsid-1', message_id: 'mid-1' });
  assert.deepEqual(await connector.sendCommentReply({ commentId: 'comment-1', text: 'Te envié por privado.' }), { id: 'remote-id' });
  assert.deepEqual(await connector.sendDirectMessage({ recipientId: 'igsid-1', text: 'Hello' }), { id: 'remote-id' });
  assert.deepEqual(calls, [
    { url: 'https://graph.facebook.com/v24.0/178900/messages', method: 'POST', headers: { Authorization: 'Bearer private-token', 'Content-Type': 'application/json' }, body: { recipient: { comment_id: 'comment-1' }, message: { text: 'Resource' } } },
    { url: 'https://graph.facebook.com/v24.0/comment-1/replies', method: 'POST', headers: { Authorization: 'Bearer private-token', 'Content-Type': 'application/json' }, body: { message: 'Te envié por privado.' } },
    { url: 'https://graph.facebook.com/v24.0/178900/messages', method: 'POST', headers: { Authorization: 'Bearer private-token', 'Content-Type': 'application/json' }, body: { recipient: { id: 'igsid-1' }, message: { text: 'Hello' } } },
  ]);
});

test('S2 comment-triggered private reply uses the comment ID, not an ordinary DM recipient', async () => {
  const calls = [];
  const connector = createMetaConnector({ ...config, fetchImpl: async (url, options) => {
    calls.push({ url, method: options.method, headers: options.headers, body: JSON.parse(options.body) });
    return { ok: true, json: async () => ({ recipient_id: 'igsid-1', message_id: 'mid-1' }) };
  } });
  assert.deepEqual(await connector.sendPrivateReply({ commentId: 'comment-1', text: 'Aquí tienes el recurso: https://example.org/' }), { recipient_id: 'igsid-1', message_id: 'mid-1' });
  assert.deepEqual(calls, [{ url: 'https://graph.instagram.com/v24.0/178900/messages', method: 'POST', headers: { Authorization: 'Bearer private-token', 'Content-Type': 'application/json' }, body: { recipient: { comment_id: 'comment-1' }, message: { text: 'Aquí tienes el recurso: https://example.org/' } } }]);
});

test('S2 private reply rejects invalid/oversized input and never treats an empty acknowledgement as delivered', async () => {
  let calls = 0;
  const connector = createMetaConnector({ ...config, fetchImpl: async () => { calls++; return { ok: true, json: async () => ({}) }; } });
  for (const input of [{ commentId: '../escape', text: 'x' }, { commentId: 'c', text: ' ' }, { commentId: 'c', text: 'é'.repeat(501) }]) {
    await assert.rejects(connector.sendPrivateReply(input), TypeError);
  }
  assert.equal(calls, 0);
  await assert.rejects(connector.sendPrivateReply({ commentId: 'c', text: 'é'.repeat(500) }), error => error.message === 'Meta request failed');
  assert.equal(calls, 1);
});

test('invalid configuration and event input fail before any send', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error('unexpected'); };
  for (const bad of [{ accessToken: '' }, { accountId: '../escape' }, { apiVersion: 'latest' }, { loginMethod: 'custom' }, { fetchImpl: null }]) assert.throws(() => createMetaConnector({ ...config, fetchImpl, ...bad }), TypeError);
  const connector = createMetaConnector({ ...config, fetchImpl });
  for (const input of [{ commentId: '../escape', text: 'x' }, { commentId: 'ok', text: ' ' }]) await assert.rejects(connector.sendCommentReply(input), TypeError);
  for (const input of [{ recipientId: '', text: 'x' }, { messageId: 'event-id', text: 'x' }, { recipientId: 'ok', text: '' }]) await assert.rejects(connector.sendDirectMessage(input), TypeError);
  assert.equal(calls, 0);
});

test('status and network failures are generic and never retry', async () => {
  let calls = 0;
  const connector = createMetaConnector({ ...config, fetchImpl: async () => { calls++; return { ok: false, status: 403, text: async () => 'private response' }; } });
  await assert.rejects(connector.sendCommentReply({ commentId: 'c', text: 'x' }), error => error.message === 'Meta request failed (403)' && !error.message.includes('private'));
  assert.equal(calls, 1);
  for (const detail of ['private-token network detail', 'Meta request failed private-token network detail']) {
    const broken = createMetaConnector({ ...config, fetchImpl: async () => { throw new Error(detail); } });
    await assert.rejects(broken.sendDirectMessage({ recipientId: 'sender', text: 'x' }), error => error.message === 'Meta request failed');
  }
});
