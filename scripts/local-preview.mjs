import { createServer } from 'node:http';
import app from '../dist/server/index.js';

const port = Number(process.env.PORT || 8787);
createServer(async (incoming, outgoing) => {
  try {
    const request = new Request(`http://127.0.0.1:${port}${incoming.url}`, {
      method: incoming.method, headers: incoming.headers,
    });
    const response = await app.fetch(request, {}, { waitUntil(promise) { promise.catch(() => {}); } });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500, { 'Content-Type': 'text/plain' });
    outgoing.end('Preview could not complete the request.');
  }
}).listen(port, '127.0.0.1', () => console.log(`Local: http://127.0.0.1:${port}`));
