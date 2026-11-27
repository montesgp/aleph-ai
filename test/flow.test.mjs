import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFlow } from '../src/flow.mjs';

function setup() {
  const calls = [];
  const flow = createFlow({ connector: {
    async sendCommentReply(payload) { calls.push(['comment', payload]); },
    async sendDirectMessage(payload) { calls.push(['dm', payload]); },
  } });
  flow.configure({ videoId: 'video-1', keyword: 'Security', resource: 'https://example.org/guide' });
  return { flow, calls };
}

test('configuration and events reject before sending or changing history', async () => {
  assert.throws(() => createFlow({ connector: {} }), /connector/i);
  const { flow, calls } = setup();
  assert.throws(() => flow.configure({ videoId: '', keyword: 'security', resource: 'guide' }), /videoId/i);
  assert.throws(() => flow.configure({ videoId: 'video-2', keyword: '   ', resource: 'guide' }), /keyword/i);
  assert.throws(() => flow.configure({ videoId: 'video-2', keyword: 'security', resource: '' }), /resource/i);
  await assert.rejects(flow.receive({ id: 'bad', kind: 'comment', text: 'security' }), /videoId/i);
  await assert.rejects(flow.receive({ id: '', kind: 'dm', text: 'security' }), /id/i);
  await assert.rejects(flow.receive({ id: 'bad', kind: 'other', text: 'security' }), /kind/i);
  assert.deepEqual(flow.history(), []);
  assert.deepEqual(calls, []);
});

test('exact normalized word or phrase matching and selected video', async () => {
  const { flow, calls } = setup();
  for (const event of [
    { id: '1', kind: 'comment', videoId: 'other', text: 'security' },
    { id: '2', kind: 'comment', videoId: 'video-1', text: 'cybersecurity' },
    { id: '3', kind: 'dm', text: 'securityguard' },
  ]) assert.deepEqual(await flow.receive(event), { status: 'ignored' });
  assert.deepEqual(calls, []);
  assert.deepEqual(await flow.receive({ id: '4', kind: 'comment', videoId: 'video-1', text: '  SECURITY! ' }), { status: 'sent' });
  assert.equal(calls[0][0], 'comment');
  assert.equal(calls[0][1].commentId, '4');
  assert.match(calls[0][1].text, /mensaje directo/i);
  assert.doesNotMatch(calls[0][1].text, /Instagram me bloquea/i);
  assert.deepEqual(await flow.receive({ id: '4', kind: 'comment', videoId: 'video-1', text: 'security' }), { status: 'duplicate' });
  assert.deepEqual(await flow.receive({ id: '4', kind: 'dm', text: 'security' }), { status: 'sent' });
  assert.equal(calls[1][0], 'dm');
  assert.equal(calls[1][1].messageId, '4');
  assert.match(calls[1][1].text, /https:\/\/example.org\/guide/);
  assert.match(calls[0][1].text, /Pídeme.*Si quieres.*puedes consultarme/);
  assert.match(calls[1][1].text, /Aquí tienes el recurso/);
  assert.match(calls[1][1].text, /a qué te dedicas/i);
  assert.deepEqual(await flow.receive({ id: '4', kind: 'dm', text: 'security' }), { status: 'duplicate' });
  assert.equal(flow.history().length, 2);
});

test('concurrent duplicate reserves one send and leaves history unchanged until delivery', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const calls = [];
  const flow = createFlow({ connector: {
    async sendCommentReply(payload) { calls.push(payload); await pending; },
    async sendDirectMessage() {},
  } });
  flow.configure({ videoId: 'v', keyword: 'security', resource: 'guide' });
  const event = { id: 'c', kind: 'comment', videoId: 'v', text: 'security' };
  const first = flow.receive(event);
  const second = await flow.receive(event);
  assert.deepEqual(second, { status: 'duplicate' });
  assert.equal(calls.length, 1);
  assert.deepEqual(flow.history(), []);
  release();
  assert.deepEqual(await first, { status: 'sent' });
  assert.deepEqual(flow.history(), [{ id: 'c', kind: 'comment' }]);
});

test('phrase boundaries and failed sends can retry', async () => {
  let fail = true;
  const calls = [];
  const flow = createFlow({ connector: {
    async sendCommentReply(payload) { calls.push(payload); if (fail) throw Error('offline'); },
    async sendDirectMessage() {},
  } });
  flow.configure({ videoId: 'v', keyword: 'security guide', resource: 'guide' });
  const event = { id: 'c', kind: 'comment', videoId: 'v', text: 'Security   GUIDE!' };
  assert.deepEqual(await flow.receive({ ...event, text: 'security guidelines' }), { status: 'ignored' });
  await assert.rejects(flow.receive(event), /offline/);
  assert.deepEqual(flow.history(), []);
  fail = false;
  assert.deepEqual(await flow.receive(event), { status: 'sent' });
  assert.equal(calls.length, 2);
  assert.equal(flow.history().length, 1);
});
