import { createPilotServer } from './pilot-server.mjs';

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Invalid PORT');
  process.exitCode = 1;
} else {
  createPilotServer().listen(port, '0.0.0.0');
}
