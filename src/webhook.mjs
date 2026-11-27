import { createServer } from 'node:http';
import { verifyChallenge, verifySignature } from './meta.mjs';

const MAX_BODY = 1024 * 1024;
const validSecret = value => typeof value === 'string' && value.length > 0 && value.trim() === value && !/[\r\n]/.test(value);

function reply(response, status, body, type = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': type });
  response.end(body);
}

function validEnvelope(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && value.object === 'instagram' && Array.isArray(value.entry) && value.entry.length > 0
    && value.entry.every(entry => entry !== null && typeof entry === 'object' && !Array.isArray(entry)
      && typeof entry.id === 'string' && entry.id.length > 0
      && ((Array.isArray(entry.messaging) && entry.messaging.length > 0)
        || (Array.isArray(entry.changes) && entry.changes.length > 0)));
}

export function createWebhookServer({ verifyToken, appSecret, onEvent } = {}) {
  if (!validSecret(verifyToken) || !validSecret(appSecret) || typeof onEvent !== 'function') throw new TypeError('Invalid webhook configuration');

  return createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname !== '/webhooks/instagram') {
      reply(response, 404, 'Not Found');
      return;
    }
    if (request.method === 'GET') {
      const query = Object.fromEntries(url.searchParams);
      const challenge = verifyChallenge(query, verifyToken);
      reply(response, challenge === null ? 403 : 200, challenge === null ? 'Forbidden' : challenge);
      return;
    }
    if (request.method !== 'POST') {
      reply(response, 405, 'Method Not Allowed');
      return;
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BODY) {
        reply(response, 413, 'Payload Too Large');
        return;
      }
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks);
    if (!verifySignature(raw, request.headers['x-hub-signature-256'], appSecret)) {
      reply(response, 403, 'Forbidden');
      return;
    }
    let envelope;
    try {
      envelope = JSON.parse(raw.toString('utf8'));
    } catch {
      reply(response, 400, 'Bad Request');
      return;
    }
    if (!validEnvelope(envelope)) {
      reply(response, 400, 'Bad Request');
      return;
    }
    try {
      await onEvent(envelope);
      reply(response, 200, 'OK');
    } catch {
      reply(response, 503, 'Service Unavailable');
    }
  });
}
