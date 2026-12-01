// Start the local simulation on the selected free port. Usage: node tools/serve-local.mjs <project root> <port>
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, portText] = process.argv.slice(2);
const port = Number(portText);
if (!root || !Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error('Usage: node tools/serve-local.mjs <project root> <port>');
  process.exit(2);
}
process.chdir(root);
const { createServer } = await import(pathToFileURL(join(root, 'src', 'server.mjs')).href);
createServer().listen(port, '127.0.0.1', () => console.log(`Local simulation: http://127.0.0.1:${port}`));
