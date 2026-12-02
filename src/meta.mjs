import { createHmac, timingSafeEqual } from 'node:crypto';

const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const secret = value => typeof value === 'string' && value.length > 0 && value.trim() === value && !/[\r\n]/.test(value);

export function verifyChallenge(query, verifyToken) {
  if (!query || query['hub.mode'] !== 'subscribe' || !secret(verifyToken) || !secret(query['hub.verify_token']) || typeof query['hub.challenge'] !== 'string' || !query['hub.challenge']) return null;
  const actual = Buffer.from(query['hub.verify_token']);
  const expected = Buffer.from(verifyToken);
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? query['hub.challenge'] : null;
}

export function verifySignature(rawBody, header, appSecret) {
  if (!Buffer.isBuffer(rawBody) || !secret(appSecret) || typeof header !== 'string' || !/^sha256=[0-9a-f]{64}$/.test(header)) return false;
  const digest = createHmac('sha256', appSecret).update(rawBody).digest();
  return timingSafeEqual(digest, Buffer.from(header.slice(7), 'hex'));
}

export function createMetaConnector({ accessToken, accountId, apiVersion, loginMethod = 'instagram', fetchImpl = globalThis.fetch } = {}) {
  if (!secret(accessToken) || !identifier(accountId) || typeof apiVersion !== 'string' || !/^v[1-9][0-9]*\.[0-9]+$/.test(apiVersion) || !['instagram', 'unified'].includes(loginMethod) || typeof fetchImpl !== 'function') throw new TypeError('Invalid Meta configuration');
  const graphHost = loginMethod === 'unified' ? 'graph.facebook.com' : 'graph.instagram.com';

  async function send(path, body) {
    let response;
    try {
      response = await fetchImpl(`https://${graphHost}/${apiVersion}/${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new Error('Meta request failed');
    }
    if (!response.ok) {
      throw new Error(Number.isInteger(response.status) && response.status >= 100 && response.status <= 599
        ? `Meta request failed (${response.status})` : 'Meta request failed');
    }
    try {
      return await response.json();
    } catch {
      throw new Error('Meta request failed');
    }
  }

  return {
    async sendCommentReply({ commentId, text } = {}) {
      if (!identifier(commentId) || typeof text !== 'string' || !text.trim()) throw new TypeError('Invalid Meta event');
      return send(`${commentId}/replies`, { message: text });
    },
    async sendDirectMessage({ recipientId, text } = {}) {
      if (!identifier(recipientId) || typeof text !== 'string' || !text.trim()) throw new TypeError('Invalid Meta event');
      return send(`${accountId}/messages`, { recipient: { id: recipientId }, message: { text } });
    },
    async sendPrivateReply({ commentId, text } = {}) {
      if (!identifier(commentId) || typeof text !== 'string' || !text.trim() || Buffer.byteLength(text, 'utf8') > 1000) throw new TypeError('Invalid Meta event');
      const result = await send(`${accountId}/messages`, { recipient: { comment_id: commentId }, message: { text } });
      if (!identifier(result?.recipient_id) || !identifier(result?.message_id)) throw new Error('Meta request failed');
      return result;
    },
  };
}
