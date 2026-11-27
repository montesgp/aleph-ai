import { createServer } from './server.mjs';

createServer().listen(3000, '127.0.0.1', () => {
  console.log('Simulación local: http://127.0.0.1:3000');
});
