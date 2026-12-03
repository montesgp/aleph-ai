import { createServer } from 'node:http';

// Intentionally separate from the unauthenticated local console and unbound Meta webhook.
export function createPilotServer() {
  return createServer((request, response) => {
    const healthy = request.method === 'GET' && request.url === '/health';
    response.writeHead(healthy ? 200 : 404, {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    response.end(healthy ? 'OK' : 'Not Found');
  });
}
