import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateReplyFlow } from '../src/private-replies.mjs';

const campaign = { mediaId: '1789001', keyword: 'NET', resource: 'https://example.org/net' };
const comment = { commentId: '179001', mediaId: '1789001', text: '¿Me pasas el recurso NET?' };
const ack = { recipient_id: 'igsid-1', message_id: 'mid-1' };

function recorder(overrides = {}) {
  const calls = [];
  const connector = {
    async sendPrivateReply(input) { calls.push(['private', input]); return ack; },
    async sendCommentReply(input) { calls.push(['public', input]); return { id: 'reply-1' }; },
    ...overrides,
  };
  return { calls, connector, flow: createPrivateReplyFlow({ connector, campaign }) };
}

test('S2/S4 sends the resource privately first, confirms publicly only after an acknowledgement, and deduplicates', async () => {
  const { calls, flow } = recorder();
  assert.deepEqual(await flow.receiveComment(comment), { status: 'sent' });
  assert.deepEqual(calls, [
    ['private', { commentId: '179001', text: 'Aquí tienes el recurso: https://example.org/net' }],
    ['public', { commentId: '179001', text: 'Te envié por privado.' }],
  ]);
  assert.deepEqual(await flow.receiveComment(comment), { status: 'duplicate' });
  assert.equal(calls.length, 2);
});

test('S2 ignores another media or an unapproved phrase without sending, then accepts a valid event', async () => {
  const { calls, flow } = recorder();
  assert.deepEqual(await flow.receiveComment({ ...comment, mediaId: '1789002' }), { status: 'ignored' });
  assert.deepEqual(await flow.receiveComment({ ...comment, text: 'Pásame otro recurso' }), { status: 'ignored' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await flow.receiveComment({ ...comment, text: 'Me pasas net, por favor?' }), { status: 'sent' });
  assert.equal(calls.length, 2);
});

test('S4 unknown private-send outcome or missing acknowledgement cannot claim delivery or send publicly', async () => {
  for (const outcome of ['throw', 'empty']) {
    const calls = [];
    const { flow } = recorder({ async sendPrivateReply(input) { calls.push(input); if (outcome === 'throw') throw new Error('timeout'); return {}; }, async sendCommentReply() { throw new Error('public confirmation must not be sent'); } });
    assert.deepEqual(await flow.receiveComment(comment), { status: 'manual_review' });
    assert.deepEqual(await flow.receiveComment(comment), { status: 'manual_review' });
    assert.deepEqual(calls, [{ commentId: '179001', text: 'Aquí tienes el recurso: https://example.org/net' }]);
  }
});

test('S4 unknown public acknowledgement does not repeat the private reply or publicly claim completion', async () => {
  for (const outcome of ['throw', 'empty']) {
    const calls = [];
    const { flow } = recorder({
      async sendPrivateReply(input) { calls.push(['private', input]); return ack; },
      async sendCommentReply(input) { calls.push(['public', input]); if (outcome === 'throw') throw new Error('timeout after send'); return {}; },
    });
    assert.deepEqual(await flow.receiveComment(comment), { status: 'manual_review' });
    assert.deepEqual(await flow.receiveComment(comment), { status: 'manual_review' });
    assert.equal(calls.length, 2);
    assert.equal(calls[0][0], 'private');
    assert.equal(calls[1][0], 'public');
  }
});

test('S2 simultaneous duplicate comments cause only one private and one public operation', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const calls = [];
  const { flow } = recorder({ async sendPrivateReply(input) { calls.push(input); await gate; return ack; }, async sendCommentReply(input) { calls.push(input); return { id: 'reply-1' }; } });
  const first = flow.receiveComment(comment);
  assert.deepEqual(await flow.receiveComment(comment), { status: 'duplicate' });
  release();
  assert.deepEqual(await first, { status: 'sent' });
  assert.equal(calls.length, 2);
});

test('S2 invalid campaign or comment is rejected without a send or consuming the valid event', async () => {
  const { calls, connector, flow } = recorder();
  for (const bad of [{ ...comment, commentId: '../escape' }, { ...comment, text: '' }, { ...comment, mediaId: '' }]) await assert.rejects(flow.receiveComment(bad), TypeError);
  assert.equal(calls.length, 0);
  assert.throws(() => createPrivateReplyFlow({ connector, campaign: { ...campaign, mediaId: 'reel-shortcode' } }), TypeError);
  assert.deepEqual(await flow.receiveComment(comment), { status: 'sent' });
  assert.equal(calls.length, 2);
});
