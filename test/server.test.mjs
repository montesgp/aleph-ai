import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../src/server.mjs';

async function local(t) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path = '/', fields, headers = {}) => {
    if (headers.host) return new Promise((resolve, reject) => {
      const body = fields === undefined ? '' : new URLSearchParams(fields).toString();
      const wire = http.request(base + path, { method: fields === undefined ? 'GET' : 'POST', headers: {
        ...(fields === undefined ? {} : { 'content-type': 'application/x-www-form-urlencoded' }), ...headers,
      } }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString() }));
      });
      wire.on('error', reject);
      wire.end(body);
    });
    const response = await fetch(base + path, fields === undefined ? { headers } : {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(fields),
    });
    return { status: response.status, body: await response.text() };
  };
}

test('local simulation editor renders and emits only simulated outbound messages', async t => {
  const request = await local(t);
  const home = await request();
  assert.equal(home.status, 200);
  assert.match(home.body, /SIMULACIÓN/);
  assert.match(home.body, /no se envía nada a Instagram/i);
  assert.match(home.body, /Estado de integraciones/);
  assert.match(home.body, /Meta: no conectada/);
  assert.match(home.body, /Webhook: no activo/);
  assert.match(home.body, /IA: no requerida para palabras clave exactas/);
  for (const name of ['videoId', 'keyword', 'resource', 'kind', 'id', 'text']) assert.match(home.body, new RegExp(`name="${name}"`));
  const config = await request('/configure', { videoId: 'v1', keyword: 'Security', resource: 'https://example.org/guia' });
  assert.equal(config.status, 200);
  assert.match(config.body, /Security/);
  const comment = await request('/simulate', { kind: 'comment', id: 'c1', videoId: 'v1', text: 'security!' });
  assert.equal(comment.status, 200);
  assert.match(comment.body, /Enviado en simulación/);
  assert.match(comment.body, /Pídeme el recurso/);
  const dm = await request('/simulate', { kind: 'dm', id: 'd1', videoId: 'v1', text: 'security' });
  assert.equal(dm.status, 200);
  assert.match(dm.body, /Aquí tienes el recurso: https:\/\/example.org\/guia/);
  assert.match(dm.body, /¿A qué te dedicas\?/);
  const duplicate = await request('/simulate', { kind: 'dm', id: 'd1', videoId: 'v1', text: 'security' });
  assert.equal(duplicate.status, 200);
  assert.match(duplicate.body, /Duplicado/);
  assert.equal((duplicate.body.match(/Aquí tienes el recurso:/g) || []).length, 1);
  const ignored = await request('/simulate', { kind: 'comment', id: 'c2', videoId: 'other', text: 'security' });
  assert.equal(ignored.status, 200);
  assert.match(ignored.body, /Ignorado/);
  assert.equal((ignored.body.match(/Pídeme el recurso/g) || []).length, 1);
});

test('invalid forms and oversized bodies return 400 without modifying campaign or outbound timeline', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', { videoId: 'v', keyword: 'security', resource: 'guide' })).status, 200);
  assert.equal((await request('/simulate', { kind: 'dm', id: 'ok', videoId: 'v', text: 'security' })).status, 200);
  for (const [path, fields] of [
    ['/configure', { videoId: 'changed', keyword: ' ', resource: 'other' }],
    ['/simulate', { kind: 'comment', id: 'bad', videoId: '', text: 'security' }],
    ['/simulate', { kind: 'unknown', id: 'bad', videoId: 'v', text: 'security' }],
    ['/simulate', { kind: 'dm', id: 'bad', videoId: 'v', text: '' }],
    ['/simulate', { kind: 'dm', id: 'bad', videoId: 'v', text: 'x'.repeat(20000) }],
    ['/configure', { videoId: 'other', keyword: 'security', resource: 'guide', unexpected: 'field' }],
  ]) {
    const result = await request(path, fields);
    assert.equal(result.status, 400);
    assert.match(result.body, /Solicitud inválida/);
    const after = await request();
    assert.equal(after.status, 200);
    assert.match(after.body, /value="v"/);
    assert.doesNotMatch(after.body, /value="changed"/);
    assert.equal((after.body.match(/Aquí tienes el recurso:/g) || []).length, 1);
  }
  assert.equal((await request('/missing', {})).status, 404);
});

test('cross-origin POST and hostile Host are forbidden without changing campaign or outbound messages', async t => {
  const request = await local(t);
  const campaign = { videoId: 'v', keyword: 'security', resource: 'guide' };
  assert.equal((await request('/configure', campaign)).status, 200);
  assert.equal((await request('/simulate', { kind: 'dm', id: 'ok', videoId: 'v', text: 'security' })).status, 200);
  const before = await request();
  assert.equal(before.status, 200);
  for (const [path, fields, headers] of [
    ['/configure', { ...campaign, resource: 'hijacked' }, { origin: 'https://evil.example' }],
    ['/simulate', { kind: 'dm', id: 'attack', videoId: 'v', text: 'security' }, { origin: 'https://evil.example' }],
    ['/configure', { ...campaign, resource: 'hijacked' }, { host: 'evil.example' }],
    ['/simulate', { kind: 'dm', id: 'attack', videoId: 'v', text: 'security' }, { host: 'evil.example' }],
  ]) {
    const rejected = await request(path, fields, headers);
    assert.equal(rejected.status, 403, `${path}: ${JSON.stringify(headers)}`);
    assert.equal((await request()).body, before.body);
  }
  const hostileGet = await request('/', undefined, { host: 'evil.example' });
  assert.equal(hostileGet.status, 403);
  const allowed = await request('/simulate', { kind: 'dm', id: 'next', videoId: 'v', text: 'security' });
  assert.equal(allowed.status, 200);
  assert.equal((allowed.body.match(/Aquí tienes el recurso:/g) || []).length, 2);
});

test('DM with a different campaign video is rejected without an outbound message', async t => {
  const request = await local(t);
  await request('/configure', { videoId: 'video-a', keyword: 'security', resource: 'only-video-a' });
  const before = (await request()).body;
  const result = await request('/simulate', { kind: 'dm', id: 'dm-b', videoId: 'video-b', text: 'security' });
  assert.equal(result.status, 400);
  assert.equal((await request()).body, before);
});

test('all user-supplied configuration, event IDs and messages are HTML-escaped', async t => {
  const request = await local(t);
  const marker = '<script>alert("x")</script>';
  assert.equal((await request('/configure', { videoId: `v${marker}`, keyword: `security${marker}`, resource: marker })).status, 200);
  const shown = await request('/simulate', { kind: 'dm', id: marker, videoId: `v${marker}`, text: `security${marker}` });
  assert.equal(shown.status, 200);
  assert.doesNotMatch(shown.body, /<script>/);
  assert.match(shown.body, /&lt;script&gt;/);
  assert.match(shown.body, /&quot;x&quot;/);
  const after = await request();
  assert.doesNotMatch(after.body, /<script>/);
  assert.match(after.body, /&lt;script&gt;/);
});

const NET_REPLY = 'No estás obligado pero es más fácil si me seguís y me pedis por DM el recurso “NET”. Nos evitamos ambos bloqueos y me aseguro que te entregué el recurso. Esto también te abre la oportunidad de consultarme lo que necesites.';
const NET_RESOURCE = 'https://protocol-explorer-alpha.vercel.app/';
const NET_VIDEO = 'https://www.instagram.com/reel/DfSJigTRHHA/?utm_source=ig_web_copy_link&cnvx=MzRlODBiNWFlZA==&avpt=MzRlODBiNWFlZA==';
const CLARIFY = '¿Qué recurso te interesa? Tengo varios; indícame la palabra clave o compárteme el video donde lo viste y te lo envío.';
const netCampaign = { videoId: 'DfSJigTRHHA', keyword: 'NET', resource: NET_RESOURCE, videoUrl: NET_VIDEO, commentReply: NET_REPLY };
const outbound = body => [...body.matchAll(/<article class="event">.*?<p>(.*?)<\/p><\/article>/gs)].map(match => match[1]);

test('approved campaign variants match comments and DMs without guessing or changing rejected state', async t => {
  const request = await local(t);
  const home = await request();
  assert.equal(home.status, 200);
  assert.match(home.body, /name="keywordVariants"/);
  const campaign = { videoId: 'v', keyword: 'robotics-labs', keywordVariants: 'robotic-lab\nrobotics-lab\nrobotcs-labs\n<script>', resource: 'https://example.org/robotics' };
  const saved = await request('/configure', campaign);
  assert.equal(saved.status, 200);
  assert.match(saved.body, /Campaña guardada · solo simulación/);
  assert.match(saved.body, /robotcs-labs/);
  assert.match(saved.body, /&lt;script&gt;/);
  assert.doesNotMatch(saved.body, /<script>/);
  for (const [id, text] of [['c1', 'robotic-lab'], ['c2', 'ROBOTICS-LAB!'], ['c3', 'robotcs-labs'], ['c4', 'robotics-labs']]) {
    const result = await request('/simulate', { kind: 'comment', id, videoId: 'v', text });
    assert.equal(result.status, 200);
    assert.match(result.body, /Enviado en simulación/);
    assert.equal(outbound(result.body).length, Number(id.slice(1)));
  }
  const dm = await request('/simulate', { kind: 'dm', id: 'd1', text: 'robotcs-labs por favor' });
  assert.equal(dm.status, 200);
  assert.match(dm.body, /Enviado en simulación/);
  assert.equal(outbound(dm.body).at(-1), 'Aquí tienes el recurso: https://example.org/robotics\n¿A qué te dedicas?');
  const before = (await request()).body;
  const unknown = await request('/simulate', { kind: 'comment', id: 'c5', videoId: 'v', text: 'robotic-labs' });
  assert.equal(unknown.status, 200);
  assert.match(unknown.body, /Ignorado: no coincide con la campaña/);
  assert.equal((await request()).body, before);
  for (const [path, fields] of [
    ['/configure', { ...campaign, keywordVariants: Array.from({ length: 51 }, (_, i) => `alias${i}`).join('\n'), resource: 'changed' }],
    ['/simulate', { kind: 'comment', id: 'c6', videoId: 'v', text: 'robotics-labs', keywordVariants: 'unexpected' }],
  ]) {
    const rejected = await request(path, fields);
    assert.equal(rejected.status, 400);
    assert.match(rejected.body, /Solicitud inválida/);
    assert.equal((await request()).body, before);
  }
  const retry = await request('/simulate', { kind: 'comment', id: 'c6', videoId: 'v', text: 'robotics-labs' });
  assert.equal(retry.status, 200);
  assert.equal(outbound(retry.body).length, 6);
});

test('S1-S3 editor offers optional campaign and DM context fields with safe placeholders, not an active campaign', async t => {
  const request = await local(t);
  const home = await request();
  assert.equal(home.status, 200);
  for (const name of ['videoUrl', 'commentReply', 'sharedVideoUrl', 'accountName']) {
    assert.match(home.body, new RegExp(`name="${name}"(?![^>]*required)[^>]*>`), name);
  }
  for (const name of ['keyword', 'resource', 'id', 'text']) assert.match(home.body, new RegExp(`name="${name}"[^>]*required`), name);
  assert.match(home.body, /placeholder="https:\/\/www.instagram.com\/reel\/DfSJigTRHHA\/"/);
  assert.match(home.body, /placeholder="DfSJigTRHHA"/);
  assert.match(home.body, /placeholder="NET"/);
  assert.match(home.body, /placeholder="https:\/\/protocol-explorer-alpha.vercel.app\/"/);
  assert.ok(home.body.includes(`placeholder="${NET_REPLY}"`));
  assert.match(home.body, /no es el ID numérico de medio de Meta/);
  assert.match(home.body, /usa el código del reel \(DfSJigTRHHA\) como ID del video/);
  assert.doesNotMatch(home.body, /value="(NET|DfSJigTRHHA)"/);
  const before = await request('/simulate', { kind: 'dm', id: 'd0', text: 'NET' });
  assert.equal(before.status, 400);
  assert.deepEqual(outbound((await request()).body), []);
});

test('S2 configured comment copy is sent verbatim; blank optional fields keep previous default copy', async t => {
  const request = await local(t);
  const saved = await request('/configure', netCampaign);
  assert.equal(saved.status, 200);
  assert.match(saved.body, /Campaña guardada · solo simulación/);
  assert.ok(saved.body.includes(`value="${NET_VIDEO.replaceAll('&', '&amp;')}"`));
  assert.ok(saved.body.includes(`>${NET_REPLY}</textarea>`));
  const comment = await request('/simulate', { kind: 'comment', id: 'c1', videoId: 'DfSJigTRHHA', text: 'NET por favor' });
  assert.equal(comment.status, 200);
  assert.match(comment.body, /Enviado en simulación/);
  assert.deepEqual(outbound(comment.body), [NET_REPLY]);
  const missingVideo = await request('/simulate', { kind: 'comment', id: 'c2', videoId: '', text: 'NET' });
  assert.equal(missingVideo.status, 400);
  assert.deepEqual(outbound((await request()).body), [NET_REPLY]);
  const plain = await request('/configure', { videoId: 'v1', keyword: 'Security', resource: 'guide', videoUrl: '', commentReply: '  ' });
  assert.equal(plain.status, 200);
  assert.doesNotMatch(plain.body, /DfSJigTRHHA\/\?/);
  const fallback = await request('/simulate', { kind: 'comment', id: 'c3', videoId: 'v1', text: 'security' });
  assert.deepEqual(outbound(fallback.body), [NET_REPLY, '¡Gracias! Pídeme el recurso &quot;Security&quot; por mensaje directo y te lo envío. Si quieres, también puedes consultarme sobre esta profesión.']);
});

test('S1 and S3 DM context: tag in text, shared reel ignoring tracking, account greeting, blank video ID', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', netCampaign)).status, 200);
  const tagged = await request('/simulate', { kind: 'dm', id: 'd1', videoId: '', text: 'Hola genio me pasas el recurso de NET', sharedVideoUrl: '', accountName: 'Ana' });
  assert.equal(tagged.status, 200);
  assert.match(tagged.body, /Enviado en simulación/);
  const shared = await request('/simulate', { kind: 'dm', id: 'd2', text: 'Hola me pasas el recurso', sharedVideoUrl: 'https://instagram.com/reel/DfSJigTRHHA?igsh=abc' });
  assert.equal(shared.status, 200);
  assert.match(shared.body, /Enviado en simulación/);
  assert.deepEqual(outbound(shared.body), [
    `¡Hola, Ana! Aquí tienes el recurso: ${NET_RESOURCE}\n¿A qué te dedicas?`,
    `Aquí tienes el recurso: ${NET_RESOURCE}\n¿A qué te dedicas?`,
  ]);
  const mismatch = await request('/simulate', { kind: 'dm', id: 'd3', videoId: 'other', text: 'NET' });
  assert.equal(mismatch.status, 400);
  const videoOnly = await request('/simulate', { kind: 'dm', id: 'd4', text: '', sharedVideoUrl: NET_VIDEO });
  assert.equal(videoOnly.status, 400);
  assert.equal(outbound((await request()).body).length, 2);
});

test('S3 generic APP or resource request shows a clarification notice and sends no resource', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', netCampaign)).status, 200);
  const first = await request('/simulate', { kind: 'dm', id: 'd1', text: 'Hola me envias la APP', accountName: 'Ana' });
  assert.equal(first.status, 200);
  assert.match(first.body, /role="status">Aclaración enviada en simulación: se preguntó qué recurso quiere; no se envió ningún enlace\.</);
  const second = await request('/simulate', { kind: 'dm', id: 'd2', text: 'Hola me pasas el recurso', sharedVideoUrl: 'https://www.instagram.com/reel/OtherCode1/' });
  assert.match(second.body, /Aclaración enviada en simulación/);
  assert.deepEqual(outbound(second.body), [`¡Hola, Ana! ${CLARIFY}`, CLARIFY]);
  assert.ok(!second.body.includes(`recurso: ${NET_RESOURCE}`));
  const duplicate = await request('/simulate', { kind: 'dm', id: 'd1', text: 'Hola me envias la APP' });
  assert.match(duplicate.body, /Duplicado/);
  assert.equal(outbound(duplicate.body).length, 2);
});

test('S1 invalid shared reel URL is rejected instead of silently routing NET', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', netCampaign)).status, 200);
  for (const sharedVideoUrl of ['hola', 'https://www.instagram.com/p/OtherCode1/', 'https://evil.example/reel/DfSJigTRHHA/']) {
    const result = await request('/simulate', { kind: 'dm', id: 'bad', text: 'NET', sharedVideoUrl });
    assert.equal(result.status, 400, sharedVideoUrl);
    assert.deepEqual(outbound(result.body), []);
  }
  assert.equal((await request('/simulate', { kind: 'dm', id: 'bad', text: 'NET' })).status, 200);
});

test('S3 existing DM without account name preserves its delivery text', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', { videoId: 'video-1', keyword: 'Security', resource: 'R' })).status, 200);
  const result = await request('/simulate', { kind: 'dm', id: 'd1', videoId: 'video-1', text: 'security' });
  assert.equal(result.status, 200);
  assert.deepEqual(outbound(result.body), ['Aquí tienes el recurso: R\n¿A qué te dedicas?']);
});

test('S2 comment rejects DM-only context without changing outbound history', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', netCampaign)).status, 200);
  for (const extra of [{ accountName: 'Ana' }, { sharedVideoUrl: 'https://www.instagram.com/reel/OtherCode1/' }]) {
    const result = await request('/simulate', { kind: 'comment', id: 'c1', videoId: 'DfSJigTRHHA', text: 'NET', ...extra });
    assert.equal(result.status, 400);
    assert.deepEqual(outbound(result.body), []);
  }
});

test('S1 invalid campaign video URL and sibling-route fields are rejected without changing state', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', netCampaign)).status, 200);
  assert.equal((await request('/simulate', { kind: 'dm', id: 'ok', text: 'NET' })).status, 200);
  const before = (await request()).body;
  for (const [path, fields] of [
    ['/configure', { ...netCampaign, videoId: 'changed', videoUrl: 'https://evil.example/reel/DfSJigTRHHA/' }],
    ['/configure', { ...netCampaign, videoId: 'changed', sharedVideoUrl: NET_VIDEO }],
    ['/configure', { ...netCampaign, videoId: 'changed', accountName: 'Ana' }],
    ['/simulate', { kind: 'comment', id: 'bad', videoId: 'DfSJigTRHHA', text: 'NET', commentReply: 'otro' }],
    ['/simulate', { kind: 'dm', id: 'bad', text: 'NET', videoUrl: NET_VIDEO }],
  ]) {
    const result = await request(path, fields);
    assert.equal(result.status, 400, `${path}: ${Object.keys(fields)}`);
    assert.equal((await request()).body, before);
  }
});

test('optional campaign and DM fields are HTML-escaped', async t => {
  const request = await local(t);
  const marker = '<script>alert("x")</script>';
  assert.equal((await request('/configure', { ...netCampaign, commentReply: `NET${marker}` })).status, 200);
  const shown = await request('/simulate', { kind: 'dm', id: 'd1', text: 'NET', accountName: marker });
  assert.equal(shown.status, 200);
  assert.doesNotMatch(shown.body, /<script>/);
  assert.ok(shown.body.includes('NET&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</textarea>'));
  assert.ok(shown.body.includes('¡Hola, &lt;script&gt;'));
});

test('S3 prospect area stays empty after simulated activity and does not leak account markup', async t => {
  const request = await local(t);
  assert.equal((await request('/configure', { videoId: 'v1', keyword: 'Security', resource: 'guide' })).status, 200);
  const comment = await request('/simulate', { kind: 'comment', id: 'c1', videoId: 'v1', text: 'security' });
  assert.equal(comment.status, 200);
  assert.match(comment.body, /Enviado en simulación/);
  const dm = await request('/simulate', { kind: 'dm', id: 'd1', text: 'security', accountName: 'ana<b>dev' });
  assert.equal(dm.status, 200);
  assert.match(dm.body, /ana&lt;b&gt;dev/);
  assert.match(dm.body, /<p class="notice" role="status">[^<]+<\/p>/);
  assert.equal((dm.body.match(/role="status"/g) || []).length, 1);
  const prospects = dm.body.match(/<section[^>]* id="prospectos"[^>]*>(.*?)<\/section>/s)?.[1];
  assert.ok(prospects);
  assert.match(prospects, /así que esta lista está vacía/);
  assert.doesNotMatch(prospects, /ana|<article|<form|<a |<button/);
  assert.equal((dm.body.match(/<form /g) || []).length, 2);
});

test('S2 world map portals link to real on-page territories with responsive, reduced-motion styles and no external assets', async t => {
  const request = await local(t);
  const home = await request();
  assert.equal(home.status, 200);
  assert.match(home.body, /<header class="world" id="mapa">/);
  const nav = home.body.match(/<nav aria-label="Mapa del mundo Aleph">(.*?)<\/nav>/s)?.[1];
  assert.ok(nav, 'world map landmark');
  const targets = [...nav.matchAll(/<a href="#([a-z-]+)"/g)].map(match => match[1]);
  assert.deepEqual(targets, ['voz', 'manana', 'campana', 'probar', 'salidas', 'prospectos', 'integraciones']);
  for (const id of targets) assert.match(home.body, new RegExp(`<section[^>]* id="${id}"`), id);
  assert.doesNotMatch(nav, /<button|<form/);
  assert.match(home.body, /<svg class="terrain"[^>]*aria-hidden="true"/);
  assert.match(home.body, /<a class="to-map" href="#mapa">Volver al mapa<\/a>/);
  assert.match(home.body, /Meta desconectada/);
  assert.doesNotMatch(home.body, /class="orb-state" role="status"/);
  const prospects = home.body.match(/<section[^>]* id="prospectos"[^>]*>(.*?)<\/section>/s)?.[1];
  assert.ok(prospects, 'prospect section');
  assert.match(prospects, /<h2[^>]*>Posibles alumnos y clientes<\/h2>/);
  assert.match(prospects, /No hay conversaciones reales ni cuentas sociales conectadas/);
  assert.match(prospects, /El origen de cada contacto se mostrará cuando exista una ingesta real/);
  assert.match(prospects, /Aleph todavía no clasifica perfiles/);
  assert.doesNotMatch(prospects, /<article|<form/);
  assert.doesNotMatch(prospects.replace(/<[^>]+>/g, ''), /\d/);
  assert.match(home.body, /@media\s*\(max-width:\s*\d+px\)\{[^@]*\.portal\{position:static/);
  assert.match(home.body, /\.journey>\*,\.region>\*\{min-width:0\}/);
  assert.match(home.body, /\.world\{[^}]*overflow:hidden/);
  assert.match(home.body, /@media\s*\(prefers-reduced-motion:\s*reduce\)\{[^@]*animation:none/);
  assert.match(home.body, /@keyframes /);
  assert.match(home.body, /:focus-visible\{outline:/);
  assert.doesNotMatch(home.body, /https?:\/\/[^"'\s]*\.(png|jpe?g|webp|svg|woff2?)|@import|<img/);
  assert.match(home.body, /<script type="module" src="\/world-scene.mjs"><\/script>/);
  const configured = await request('/configure', { videoId: 'v1', keyword: 'Security', resource: 'guide' });
  assert.match(configured.body, /<section[^>]* id="prospectos"[^>]*>(?:(?!<\/section>).)*No hay conversaciones reales/s);
});

test('S2/S4/S7 central portal opens the agent room without using devices or claiming active voice', async t => {
  const request = await local(t);
  const page = await request();
  assert.equal(page.status, 200);
  assert.match(page.body, /<canvas id="world-canvas"[^>]*aria-hidden="true"/);
  assert.match(page.body, /<a href="#voz"/);
  const room = page.body.match(/<section[^>]* id="voz"[^>]*>(.*?)<\/section>/s)?.[1];
  assert.ok(room);
  assert.match(room, /<canvas id="room-canvas"[^>]*aria-hidden="true"/);
  assert.match(room, /Micrófono no conectado/);
  assert.match(room, /<button[^>]*disabled[^>]*>.*?Hablar/s);
  assert.doesNotMatch(room, /Escuchando|Respondiendo/);
  for (const path of ['/world-scene.mjs', '/assets/three.module.js', '/assets/three.core.js']) {
    const asset = await request(path);
    assert.equal(asset.status, 200, path);
    assert.match(asset.body, /THREE|WebGLRenderer|three\.js|class Vector3/i);
    const forbidden = await request(path, undefined, { host: 'evil.example' });
    assert.equal(forbidden.status, 403);
    assert.match(forbidden.body, /Acceso prohibido/);
    assert.doesNotMatch(forbidden.body, /class WebGLRenderer/);
  }
  assert.equal((await request('/assets/unknown.js')).status, 404);
  assert.equal((await request('/world-scene.mjs', { keywordVariants: 'x' })).status, 404);
});

test('S1 world and room expose a reversible accessible portal without removing the no-JS links', async t => {
  const request = await local(t);
  const page = await request();
  assert.equal(page.status, 200);
  assert.match(page.body, /<a href="#voz"/);
  assert.match(page.body, /<a class="room-back" href="#mapa">Volver al mundo<\/a>/);
  assert.match(page.body, /\.portal-enabled\.room-active \.room-back\{position:fixed/);
  assert.match(page.body, /<section class="room" id="voz"/);
  assert.match(page.body, /<span class="room-fallback" aria-hidden="true"/);
  assert.doesNotMatch(page.body, /<html[^>]*class="portal-enabled"/);
  assert.match(page.body, /<div id="portal-transition"[^>]*aria-hidden="true"/);
  assert.match(page.body, /<script type="module" src="\/portal-transition\.mjs"><\/script>/);
  assert.match(page.body, /@media \(prefers-reduced-motion:reduce\)\{/);
  const asset = await request('/portal-transition.mjs');
  assert.equal(asset.status, 200);
  assert.match(asset.body, /popstate/);
  assert.equal((await request('/portal-transition.mjs', undefined, { host: 'evil.example' })).status, 403);
});

test('S2/S4 Aleph room accepts an unsent draft without form, microphone or fabricated response', async t => {
  const request = await local(t);
  const page = await request();
  assert.equal(page.status, 200);
  const room = page.body.match(/<section[^>]* id="voz"[^>]*>(.*?)<\/section>/s)?.[1];
  assert.ok(room);
  assert.match(room, /<label for="room-draft">Escribe tu consulta<\/label>/);
  assert.match(room, /<textarea id="room-draft"[^>]*aria-describedby="room-draft-note"[^>]*><\/textarea>/);
  assert.match(room, /<button type="button" disabled>Enviar consulta · sin conexión<\/button>/);
  assert.match(room, /id="room-draft-note">[^<]*no se envía ni se guarda/);
  assert.doesNotMatch(room, /<form|name="|getUserMedia|Escuchando|Respondiendo/);
  assert.equal((page.body.match(/<form /g) || []).length, 2);
});

test('S2 portal closes and reopens slowly enough to perceive, while reduced motion still skips it', async t => {
  const request = await local(t);
  const page = await request();
  assert.equal(page.status, 200);
  assert.match(page.body, /is-closing \.portal-vortex\{animation:portal-close \.68s/);
  assert.match(page.body, /is-opening \.portal-vortex\{animation:portal-open \.76s/);
  const script = await request('/portal-transition.mjs');
  assert.equal(script.status, 200);
  assert.match(script.body, /CLOSE_MS = 680/);
  assert.match(script.body, /OPEN_MS = 760/);
  assert.match(script.body, /reduced\.matches/);
});

test('S4 the world tells visitors how to rotate its core without turning HTML portals into canvas-only controls', async t => {
  const request = await local(t);
  const page = await request();
  assert.equal(page.status, 200);
  const world = page.body.match(/<header class="world" id="mapa">(.*?)<\/header>/s)?.[1];
  assert.ok(world);
  assert.match(world, /id="world-spin-hint"[^>]*>Arrastra el núcleo para girarlo/);
  assert.match(world, /<a href="#voz"/);
  assert.match(world, /<nav aria-label="Mapa del mundo Aleph"/);
  const scene = await request('/world-scene.mjs');
  assert.equal(scene.status, 200);
  assert.match(scene.body, /pointerdown/);
  assert.match(scene.body, /pointermove/);
});

test('S5/S7 the Aleph room uses an original 3D humanoid without claiming it listens or replies', async t => {
  const request = await local(t);
  const page = await request();
  assert.equal(page.status, 200);
  const room = page.body.match(/<section[^>]* id="voz"[^>]*>(.*?)<\/section>/s)?.[1];
  assert.ok(room);
  assert.match(room, /<canvas id="room-canvas"/);
  assert.match(room, /Micrófono no conectado/);
  assert.match(room, /<button type="button" disabled>Enviar consulta/);
  const source = await request('/world-scene.mjs');
  assert.equal(source.status, 200);
  assert.match(source.body, /function createHumanoid\(/);
  assert.match(source.body, /new THREE\.CapsuleGeometry/);
  assert.doesNotMatch(source.body, /getUserMedia|SpeechRecognition|speechSynthesis/);
});

test('S5 an Aleph favicon is a guarded, legible local SVG', async t => {
  const request = await local(t);
  const home = await request();
  assert.match(home.body, /<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg">/);
  const icon = await request('/favicon.svg');
  assert.equal(icon.status, 200);
  assert.match(icon.body, /<svg[^>]*viewBox="0 0 64 64"/);
  assert.match(icon.body, /<path[^>]*fill="#eef8ff"/i);
  assert.equal((await request('/favicon.svg', undefined, { host: 'evil.example' })).status, 403);
  assert.equal((await request('/assets/favicon.svg')).status, 404);
});

test('S5/S6 focused fields have breathing room and variants enhance to chips without losing the form value', async t => {
  const request = await local(t);
  const configured = await request('/configure', { videoId: 'v', keyword: 'robotics-labs', keywordVariants: 'robotic-lab\nrobotcs-labs', resource: 'guide' });
  assert.equal(configured.status, 200);
  assert.match(configured.body, /label\{[^}]*gap:\.8rem/);
  assert.match(configured.body, /id="variant-chips"/);
  assert.match(configured.body, /<label id="variants-label" for="variant-raw"/);
  assert.match(configured.body, /name="keywordVariants"[^>]*>robotic-lab\nrobotcs-labs<\/textarea>/);
  const comma = await request('/configure', { videoId: 'v', keyword: 'robotics-labs', keywordVariants: 'with,comma', resource: 'guide' });
  assert.equal(comma.status, 200);
  assert.match(comma.body, /name="keywordVariants"[^>]*>with,comma<\/textarea>/);
  const asset = await request('/variant-chips.mjs');
  assert.equal(asset.status, 200);
  assert.match(asset.body, /textContent/);
  assert.match(asset.body, /label\.htmlFor = input\.id/);
});

test('S4 Aleph morning entry is visibly unavailable and every source shows an honest empty state', async t => {
  const request = await local(t);
  await request('/configure', { videoId: 'v1', keyword: 'Security', resource: 'guide' });
  await request('/simulate', { kind: 'dm', id: 'd1', text: 'security' });
  const home = await request();
  assert.equal(home.status, 200);
  const morning = home.body.match(/<section[^>]* id="manana"[^>]*>(.*?)<\/section>/s)?.[1];
  assert.ok(morning, 'morning entry section');
  assert.match(morning, /<h2[^>]*>Aleph, tu entrada de cada mañana<\/h2>/);
  assert.match(morning, /<input id="ask"[^>]* disabled[^>]*aria-describedby="ask-note"/);
  assert.match(morning, /<button type="button" disabled>Preguntar a Aleph<\/button>/);
  assert.match(morning, /id="ask-note">Aleph todavía no responde: no hay un agente conectado\./);
  assert.doesNotMatch(morning, /<form|name="|role="status"|<article/);
  for (const source of ['Resuelto ayer', 'Para hoy', 'Próximos eventos', 'Calendario', 'Ideas pendientes', 'Proyectos']) {
    assert.match(morning, new RegExp(`<h3>${source}</h3><p>Sin conectar[.:]`), source);
  }
  const text = morning.replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /\d/);
  assert.doesNotMatch(text, /security|guide|Aquí tienes/i);
  assert.equal((home.body.match(/<form /g) || []).length, 2);
});
