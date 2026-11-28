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

const NET_REPLY = 'No estás obligado pero es más fácil si me seguís y me pedis por DM el recurso “NET”. Nos evitamos ambos bloqueos y me aseguro que te entregué el recurso. Esto también te abre la oportunidad de consultarme lo que necesites.';
const NET_RESOURCE = 'https://protocol-explorer-alpha.vercel.app/';
const NET_VIDEO = 'https://www.instagram.com/reel/DfSJigTRHHA/?utm_source=ig_web_copy_link&cnvx=MzRlODBiNWFlZA==&avpt=MzRlODBiNWFlZA==';
const CLARIFY = '¿Qué recurso te interesa? Tengo varios; indícame la palabra clave o compárteme el video donde lo viste y te lo envío.';

function netSetup(extra = {}) {
  const calls = [];
  const flow = createFlow({ connector: {
    async sendCommentReply(payload) { calls.push(['comment', payload]); },
    async sendDirectMessage(payload) { calls.push(['dm', payload]); },
  } });
  flow.configure({ videoId: '17900000000000001', keyword: 'NET', resource: NET_RESOURCE, videoUrl: NET_VIDEO, commentReply: NET_REPLY, ...extra });
  return { flow, calls };
}

test('S1 rejects invalid video URLs and campaign copy without replacing the configuration', async () => {
  const { flow, calls } = netSetup();
  for (const videoUrl of [
    'https://instagram.com.evil.example/reel/DfSJigTRHHA/',
    'https://evil.example/reel/DfSJigTRHHA/',
    'https://m.instagram.com/reel/DfSJigTRHHA/',
    'https://www.instagram.com/p/DfSJigTRHHA/',
    'https://www.instagram.com/reel/',
    'https://www.instagram.com/reel/DfSJigTRHHA/extra/',
    'ftp://www.instagram.com/reel/DfSJigTRHHA/',
    'not a url',
    '',
    42,
  ]) assert.throws(() => flow.configure({ videoId: 'other', keyword: 'Security', resource: 'guide', videoUrl }), /videoUrl/);
  assert.throws(() => flow.configure({ videoId: 'other', keyword: 'Security', resource: 'guide', commentReply: '  ' }), /commentReply/);
  assert.deepEqual(await flow.receive({ id: 'c1', kind: 'comment', videoId: '17900000000000001', text: 'NET' }), { status: 'sent' });
  assert.deepEqual(calls, [['comment', { commentId: 'c1', text: NET_REPLY }]]);
  assert.deepEqual(flow.history(), [{ id: 'c1', kind: 'comment' }]);
});

test('S1 shared reel identity ignores tracking query, host www prefix and trailing slash', async () => {
  const { flow, calls } = netSetup();
  for (const [id, sharedVideoUrl] of [
    ['d1', 'https://www.instagram.com/reel/DfSJigTRHHA/'],
    ['d2', 'https://instagram.com/reel/DfSJigTRHHA?igsh=abc'],
  ]) assert.deepEqual(await flow.receive({ id, kind: 'dm', text: 'Hola, me pasás esto?', sharedVideoUrl }), { status: 'sent' });
  assert.deepEqual(calls, [
    ['dm', { messageId: 'd1', text: `Aquí tienes el recurso: ${NET_RESOURCE}\n¿A qué te dedicas?` }],
    ['dm', { messageId: 'd2', text: `Aquí tienes el recurso: ${NET_RESOURCE}\n¿A qué te dedicas?` }],
  ]);
  assert.deepEqual(flow.history(), [{ id: 'd1', kind: 'dm' }, { id: 'd2', kind: 'dm' }]);
});

test('S2 matching comment gets the exact configured campaign copy; default copy stays without it', async () => {
  const { flow, calls } = netSetup();
  assert.deepEqual(await flow.receive({ id: 'c1', kind: 'comment', videoId: '17900000000000001', text: 'NET por favor' }), { status: 'sent' });
  assert.deepEqual(await flow.receive({ id: 'c1', kind: 'comment', videoId: '17900000000000001', text: 'NET' }), { status: 'duplicate' });
  assert.deepEqual(await flow.receive({ id: 'c2', kind: 'comment', videoId: 'DfSJigTRHHA', text: 'NET' }), { status: 'ignored' });
  assert.deepEqual(calls, [['comment', { commentId: 'c1', text: NET_REPLY }]]);
  const plain = setup();
  assert.deepEqual(await plain.flow.receive({ id: 'c3', kind: 'comment', videoId: 'video-1', text: 'security' }), { status: 'sent' });
  assert.deepEqual(plain.calls, [['comment', { commentId: 'c3', text: '¡Gracias! Pídeme el recurso "Security" por mensaje directo y te lo envío. Si quieres, también puedes consultarme sobre esta profesión.' }]]);
});

test('S3 tag in natural text delivers with personalized or neutral greeting', async () => {
  const { flow, calls } = netSetup();
  assert.deepEqual(await flow.receive({ id: 'd1', kind: 'dm', text: 'Hola genio me pasas el recurso de NET', accountName: '  Ana  ' }), { status: 'sent' });
  assert.deepEqual(await flow.receive({ id: 'd2', kind: 'dm', text: '“NET”', accountName: '   ' }), { status: 'sent' });
  assert.deepEqual(await flow.receive({ id: 'd1', kind: 'dm', text: 'NET', accountName: 'Ana' }), { status: 'duplicate' });
  assert.deepEqual(calls, [
    ['dm', { messageId: 'd1', text: `¡Hola, Ana! Aquí tienes el recurso: ${NET_RESOURCE}\n¿A qué te dedicas?` }],
    ['dm', { messageId: 'd2', text: `Aquí tienes el recurso: ${NET_RESOURCE}\n¿A qué te dedicas?` }],
  ]);
  assert.deepEqual(flow.history(), [{ id: 'd1', kind: 'dm' }, { id: 'd2', kind: 'dm' }]);
});

test('S3 generic resource or APP request without context asks which resource and sends no link', async () => {
  const { flow, calls } = netSetup();
  assert.deepEqual(await flow.receive({ id: 'd1', kind: 'dm', text: 'Hola me pasas el recurso', accountName: 'Ana' }), { status: 'clarification' });
  assert.deepEqual(await flow.receive({ id: 'd2', kind: 'dm', text: 'Hola me envias la APP' }), { status: 'clarification' });
  assert.deepEqual(await flow.receive({ id: 'd3', kind: 'dm', text: 'Hola me pasas el recurso', sharedVideoUrl: 'https://www.instagram.com/reel/OtherCode1/' }), { status: 'clarification' });
  assert.deepEqual(await flow.receive({ id: 'd1', kind: 'dm', text: 'Hola me pasas el recurso' }), { status: 'duplicate' });
  assert.deepEqual(calls, [
    ['dm', { messageId: 'd1', text: `¡Hola, Ana! ${CLARIFY}` }],
    ['dm', { messageId: 'd2', text: CLARIFY }],
    ['dm', { messageId: 'd3', text: CLARIFY }],
  ]);
  for (const [, { text }] of calls) {
    assert.doesNotMatch(text, /NET|https?:|dedicas/);
  }
  assert.deepEqual(flow.history(), []);
});

test('S1 malformed or non-reel shared video URL rejects without sending or marking processed', async () => {
  const { flow, calls } = netSetup();
  for (const sharedVideoUrl of ['hola', '', 'https://www.instagram.com/p/OtherCode1/', 'https://evil.example/reel/DfSJigTRHHA/']) {
    await assert.rejects(flow.receive({ id: 'bad', kind: 'dm', text: 'NET', sharedVideoUrl }), /sharedVideoUrl/);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(flow.history(), []);
  assert.deepEqual(await flow.receive({ id: 'bad', kind: 'dm', text: 'NET' }), { status: 'sent' });
});

test('S3 conflicting explicit NET tag and different shared reel asks rather than sending NET', async () => {
  const { flow, calls } = netSetup();
  const event = { id: 'conflict', kind: 'dm', text: 'Hola me pasas NET', sharedVideoUrl: 'https://www.instagram.com/reel/OtherCode1/' };
  assert.deepEqual(await flow.receive(event), { status: 'clarification' });
  assert.deepEqual(calls, [['dm', { messageId: 'conflict', text: CLARIFY }]]);
  assert.deepEqual(await flow.receive(event), { status: 'duplicate' });
});

test('S3 praise without resource intent stays ignored; invalid DM context rejects without effects', async () => {
  const { flow, calls } = netSetup();
  for (const [id, text] of [['d1', 'Hola genio, me encantó el video'], ['d2', 'Excelente contenido, aplausos'], ['d3', 'mi happy hour']]) {
    assert.deepEqual(await flow.receive({ id, kind: 'dm', text }), { status: 'ignored' });
  }
  assert.deepEqual(await flow.receive({ id: 'd4', kind: 'dm', text: 'qué buen video', sharedVideoUrl: 'https://www.instagram.com/reel/OtherCode1/' }), { status: 'ignored' });
  await assert.rejects(flow.receive({ id: 'd5', kind: 'dm', text: 'NET', sharedVideoUrl: 42 }), /sharedVideoUrl/);
  await assert.rejects(flow.receive({ id: 'd5', kind: 'dm', text: 'NET', accountName: 42 }), /accountName/);
  assert.deepEqual(calls, []);
  assert.deepEqual(flow.history(), []);
  assert.deepEqual(await flow.receive({ id: 'd5', kind: 'dm', text: 'NET' }), { status: 'sent' });
  const plain = setup();
  assert.deepEqual(await plain.flow.receive({ id: 'd6', kind: 'dm', text: 'me pasas el recurso?', sharedVideoUrl: NET_VIDEO }), { status: 'clarification' });
});
