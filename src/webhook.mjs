import { createServer } from 'node:http';
import { verifyChallenge, verifySignature } from './meta.mjs';

const MAX_BODY = 1024 * 1024;
const validSecret = value => typeof value === 'string' && value.length > 0 && value.trim() === value && !/[\r\n]/.test(value);

function reply(response, status, body, type = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': type });
  response.end(body);
}

function validMessagingEvent(event) {
  return event !== null && typeof event === 'object' && !Array.isArray(event)
    && event.sender !== null && typeof event.sender === 'object'
    && typeof event.sender.id === 'string' && event.sender.id.length > 0;
}

function validChangeEvent(event) {
  return event !== null && typeof event === 'object' && !Array.isArray(event)
    && typeof event.field === 'string' && event.field.length > 0;
}

function validEnvelope(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && value.object === 'instagram' && Array.isArray(value.entry) && value.entry.length > 0
    && value.entry.every(entry => entry !== null && typeof entry === 'object' && !Array.isArray(entry)
      && typeof entry.id === 'string' && entry.id.length > 0
      && ((Array.isArray(entry.messaging) && entry.messaging.length > 0)
        || (Array.isArray(entry.changes) && entry.changes.length > 0))
      && (!('messaging' in entry) || (Array.isArray(entry.messaging) && entry.messaging.every(validMessagingEvent)))
      && (!('changes' in entry) || (Array.isArray(entry.changes) && entry.changes.every(validChangeEvent))));
}

export function createWebhookServer({ verifyToken, appSecret, onEvent } = {}) {
  if (!validSecret(verifyToken) || !validSecret(appSecret) || typeof onEvent !== 'function') throw new TypeError('Invalid webhook configuration');

  return createServer(async (request, response) => {
    let url;
    try {
      url = new URL(request.url, 'http://localhost');
    } catch {
      reply(response, 400, 'Bad Request');
      return;
    }
    if (url.pathname !== '/webhooks/instagram') {
      reply(response, 404, 'Not Found');
      return;
    }
    if (request.method === 'GET') {
      if (['hub.mode', 'hub.verify_token', 'hub.challenge'].some(key => url.searchParams.getAll(key).length !== 1)) {
        reply(response, 403, 'Forbidden');
        return;
      }
      const query = Object.fromEntries(url.searchParams);
      const challenge = verifyChallenge(query, verifyToken);
      reply(response, challenge === null ? 403 : 200, challenge === null ? 'Forbidden' : challenge);
      return;
    }
    if (request.method !== 'POST') {
      reply(response, 405, 'Method Not Allowed');
      return;
    }

    const length = request.headers['content-length'];
    if (length !== undefined && (!/^(0|[1-9][0-9]*)$/.test(length) || !Number.isSafeInteger(Number(length)))) {
      reply(response, 400, 'Bad Request');
      return;
    }
    if (length !== undefined && Number(length) > MAX_BODY) {
      reply(response, 413, 'Payload Too Large');
      return;
    }
    // Do not return from an async request iterator on overflow: it destroys
    // the socket before the 413 response can finish reaching the client.
    const raw = await new Promise(resolve => {
      const chunks = [];
      let size = 0;
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        request.off('data', onData);
        request.off('end', onEnd);
        request.off('error', onError);
        request.off('aborted', onError);
        resolve(value);
      };
      const onError = () => {
        if (!response.destroyed && !response.headersSent) reply(response, 400, 'Bad Request');
        finish(null);
      };
      const onEnd = () => finish(Buffer.concat(chunks));
      const onData = chunk => {
        size += chunk.length;
        if (size <= MAX_BODY) return void chunks.push(chunk);
        request.pause();
        reply(response, 413, 'Payload Too Large');
        response.once('finish', () => { finish(null); request.destroy(); });
      };
      request.on('data', onData);
      request.once('end', onEnd);
      request.once('error', onError);
      request.once('aborted', onError);
    });
    if (raw === null) return;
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
