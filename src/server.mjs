import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createFlow } from './flow.mjs';
import { renderConsole } from './console-view.mjs';

const MAX_BODY = 8192;
const CLIENT_MODULES = new Map([
  ['/world-scene.mjs', new URL('./world-scene.mjs', import.meta.url)],
  ['/portal-transition.mjs', new URL('./portal-transition.mjs', import.meta.url)],
  ['/variant-chips.mjs', new URL('./variant-chips.mjs', import.meta.url)],
  ['/assets/three.module.js', new URL('../node_modules/three/build/three.module.js', import.meta.url)],
  ['/assets/three.core.js', new URL('../node_modules/three/build/three.core.js', import.meta.url)],
]);
// Blank optional fields are treated as absent, as browsers submit empty inputs.
function parseForm(raw, required, optional = []) {
  const params = new URLSearchParams(raw);
  if ([...params.keys()].some(key => ![...required, ...optional].includes(key) || params.getAll(key).length !== 1)) {
    throw new TypeError('campos no válidos');
  }
  const fields = Object.fromEntries(params);
  if (required.some(key => typeof fields[key] !== 'string' || !fields[key].trim())) {
    throw new TypeError('faltan campos obligatorios');
  }
  for (const key of optional) if (!fields[key]?.trim()) delete fields[key];
  return fields;
}

async function bodyOf(request) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') {
    throw new TypeError('formato no válido');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new TypeError('formulario demasiado grande');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createServer() {
  let config;
  const timeline = [];
  const flow = createFlow({ connector: {
    async sendCommentReply({ commentId, text }) { timeline.push({ kind: 'comment', id: commentId, text }); },
    async sendDirectMessage({ messageId, text }) { timeline.push({ kind: 'dm', id: messageId, text }); },
  } });
  const server = http.createServer(async (request, response) => {
    const send = (status, notice = '') => {
      response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      response.end(renderConsole(config, timeline, notice));
    };
    const localHost = `127.0.0.1:${server.address()?.port}`;
    if (request.headers.host !== localHost ||
        (request.method === 'POST' && request.headers.origin !== undefined && request.headers.origin !== `http://${localHost}`)) {
      return send(403, 'Acceso prohibido');
    }
    if (request.method === 'GET' && request.url === '/favicon.svg') {
      try {
        const icon = await readFile(new URL('./favicon.svg', import.meta.url));
        response.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        return response.end(icon);
      } catch { return send(503, 'El ícono de Aleph no está disponible.'); }
    }
    if (request.method === 'GET' && CLIENT_MODULES.has(request.url)) {
      try {
        const source = await readFile(CLIENT_MODULES.get(request.url));
        response.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        return response.end(source);
      } catch { return send(503, 'El recurso visual no está disponible.'); }
    }
    if (request.method === 'GET' && request.url === '/') return send(200);
    if (request.method !== 'POST' || !['/configure', '/simulate'].includes(request.url)) return send(404, 'Página no encontrada');
    try {
      const raw = await bodyOf(request);
      if (request.url === '/configure') {
        const next = parseForm(raw, ['videoId', 'keyword', 'resource'], ['videoUrl', 'keywordVariants', 'commentReply']);
        flow.configure(next);
        config = Object.fromEntries(Object.entries(next).map(([key, value]) => [key, value.trim()]));
        return send(200, 'Campaña guardada · solo simulación');
      }
      const event = parseForm(raw, ['kind', 'id', 'text'], ['videoId', 'sharedVideoUrl', 'accountName']);
      if (!config || !['comment', 'dm'].includes(event.kind) || (event.kind === 'dm' && event.videoId !== undefined && event.videoId !== config.videoId)) {
        throw new TypeError('configuración, canal o video no válido');
      }
      if (event.kind === 'comment' && (event.sharedVideoUrl !== undefined || event.accountName !== undefined)) {
        throw new TypeError('campos de DM no válidos para comentarios');
      }
      const result = await flow.receive(event);
      return send(200, { sent: 'Enviado en simulación', duplicate: 'Duplicado: no se repitió el envío', ignored: 'Ignorado: no coincide con la campaña', clarification: 'Aclaración enviada en simulación: se preguntó qué recurso quiere; no se envió ningún enlace.' }[result.status]);
    } catch (error) {
      if (error instanceof TypeError) return send(400, 'Solicitud inválida: revisa los campos y el tamaño del formulario.');
      return send(500, 'Error en la simulación.');
    }
  });
  return server;
}
