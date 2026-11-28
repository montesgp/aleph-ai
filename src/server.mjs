import http from 'node:http';
import { createFlow } from './flow.mjs';

const MAX_BODY = 8192;
const SAMPLE_COMMENT_REPLY = 'No estás obligado pero es más fácil si me seguís y me pedis por DM el recurso “NET”. Nos evitamos ambos bloqueos y me aseguro que te entregué el recurso. Esto también te abre la oportunidad de consultarme lo que necesites.';
const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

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

function page(config, timeline, notice = '') {
  const field = (name, label, value = '', { placeholder, optional } = {}) => `<label>${label}<input name="${name}" value="${escapeHTML(value ?? '')}"${placeholder ? ` placeholder="${escapeHTML(placeholder)}"` : ''}${optional ? '' : ' required'} maxlength="2000"></label>`;
  const entries = timeline.length ? timeline.map(entry => `<article class="event"><span class="badge">${escapeHTML(entry.kind === 'dm' ? 'Mensaje directo' : 'Comentario')}</span><span class="event-id">${escapeHTML(entry.id)}</span><p>${escapeHTML(entry.text)}</p></article>`).join('') : '<p class="empty">Los envíos simulados aparecerán aquí.</p>';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Consola de recursos · Simulación</title><link rel="icon" href="data:,"><style>
:root{color-scheme:light;--slate:#e7edf2;--ink:#142b40;--teal:#236f7a;--amber:#d4a16b;--white:#fff}*{box-sizing:border-box}body{margin:0;background:var(--slate);color:var(--ink);font:16px/1.5 system-ui,sans-serif}header{background:var(--ink);color:var(--white);padding:2rem max(1.25rem,calc((100vw - 1200px)/2))}h1,h2{font-family:Georgia,serif;line-height:1.15;margin:.35rem 0 1rem}h1{font-size:clamp(2rem,4vw,3.4rem)}h2{font-size:1.6rem}.eyebrow{text-transform:uppercase;letter-spacing:.15em;color:var(--amber);font-size:.8rem;font-weight:700}.subtitle{max-width:65ch}main{max-width:1200px;margin:2rem auto;padding:0 1.25rem;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1.5rem}.stack{display:grid;gap:1.5rem;align-content:start}.panel{background:var(--white);border:1px solid #c8d5db;border-radius:12px;padding:1.5rem;box-shadow:0 8px 30px #142b4010}.panel p{margin-top:0}form{display:grid;gap:1rem}label{display:grid;gap:.3rem;font-weight:600}input,select,textarea{width:100%;padding:.7rem;border:1px solid #9aacb4;border-radius:6px;background:white;color:var(--ink);font:inherit}input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible{outline:3px solid var(--amber);outline-offset:3px}button{background:var(--teal);color:white;border:0;border-radius:6px;padding:.8rem 1.2rem;font:700 1rem system-ui,sans-serif;cursor:pointer}button:hover{background:var(--ink)}.notice{border-left:4px solid var(--amber);padding:.8rem 1rem;background:#fff7ed;font-weight:600}.event{border-left:3px solid var(--teal);padding:.3rem 0 .6rem 1rem;margin:1rem 0;overflow-wrap:anywhere}.event p{white-space:pre-wrap;margin:.5rem 0}.badge{display:inline-block;background:var(--slate);border-radius:20px;padding:.15rem .6rem;font-size:.8rem;font-weight:700}.event-id{font-size:.85rem;margin-left:.5rem;color:#435a68}.empty{color:#435a68}@media(max-width:750px){main{grid-template-columns:1fr;margin:1rem auto}header{padding:1.5rem 1.25rem}}@media(prefers-reduced-motion:no-preference){button{transition:background .15s ease}}
</style></head><body><header><div class="eyebrow">SIMULACIÓN · Operaciones sociales</div><h1>Consola de recursos</h1><p class="subtitle">Entorno local de prueba: no se envía nada a Instagram. No hay conexión, credenciales ni moderación real; todo queda solo en la memoria de este proceso.</p></header><main><div class="stack"><section class="panel"><h2>Campaña</h2><p>Define el video, la palabra clave y el recurso para esta simulación. Los ejemplos grises no se guardan: escribe o pega cada valor y guarda la campaña.</p><p>El código público del reel no es el ID numérico de medio de Meta; aquí solo sirve para simular. Para probar localmente, usa el código del reel (DfSJigTRHHA) como ID del video.</p><form action="/configure" method="post">${field('videoId', 'ID del video', config?.videoId, { placeholder: 'DfSJigTRHHA' })}${field('videoUrl', 'URL del reel (opcional)', config?.videoUrl, { placeholder: 'https://www.instagram.com/reel/DfSJigTRHHA/', optional: true })}${field('keyword', 'Palabra clave', config?.keyword, { placeholder: 'NET' })}${field('resource', 'Recurso', config?.resource, { placeholder: 'https://protocol-explorer-alpha.vercel.app/' })}<label>Respuesta al comentario (opcional; se envía tal cual)<textarea name="commentReply" rows="4" maxlength="2000" placeholder="${escapeHTML(SAMPLE_COMMENT_REPLY)}">${escapeHTML(config?.commentReply ?? '')}</textarea></label><button>Guardar campaña</button></form></section><section class="panel"><h2>Probar entrada</h2><p>Simula un comentario o un mensaje directo; la palabra clave o el reel compartido activan una respuesta simulada. Un pedido genérico de recurso o APP recibe una pregunta, nunca un enlace. Compartir solo el video, sin texto, aún no está soportado.</p><form action="/simulate" method="post"><label>Canal<select name="kind"><option value="comment">Comentario</option><option value="dm">Mensaje directo</option></select></label>${field('id', 'ID del comentario o mensaje')}${field('videoId', 'ID del video (obligatorio en comentarios; opcional en DM)', '', { optional: true })}${field('text', 'Texto recibido', '', { placeholder: 'Hola genio me pasas el recurso de NET' })}${field('sharedVideoUrl', 'Reel compartido en el DM (opcional)', '', { placeholder: 'https://www.instagram.com/reel/DfSJigTRHHA/', optional: true })}${field('accountName', 'Nombre de la cuenta (opcional)', '', { placeholder: 'ana.dev', optional: true })}<button>Simular entrada</button></form></section></div><div class="stack"><section class="panel"><h2>Estado de integraciones</h2><p>Meta: no conectada. Esta consola no envía mensajes reales.</p><p>Webhook: no activo. Faltan autorización, endpoint HTTPS y persistencia segura antes de recibir eventos reales.</p><p>IA: no requerida para palabras clave exactas; ningún proveedor está conectado.</p></section><section class="panel"><div class="eyebrow">Bandeja local</div><h2>Salidas simuladas</h2>${notice ? `<p class="notice" role="status">${escapeHTML(notice)}</p>` : ''}${entries}</section></div></main></body></html>`;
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
      response.end(page(config, timeline, notice));
    };
    const localHost = `127.0.0.1:${server.address()?.port}`;
    if (request.headers.host !== localHost ||
        (request.method === 'POST' && request.headers.origin !== undefined && request.headers.origin !== `http://${localHost}`)) {
      return send(403, 'Acceso prohibido');
    }
    if (request.method === 'GET' && request.url === '/') return send(200);
    if (request.method !== 'POST' || !['/configure', '/simulate'].includes(request.url)) return send(404, 'Página no encontrada');
    try {
      const raw = await bodyOf(request);
      if (request.url === '/configure') {
        const next = parseForm(raw, ['videoId', 'keyword', 'resource'], ['videoUrl', 'commentReply']);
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
