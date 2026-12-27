import { WebSocketServer, WebSocket } from 'ws';
import { once } from 'node:events';
import { validCommand, type Frame } from '../../shared/protocol.js';
import { Twin } from './twin.js';

export async function serve(port: number, warmup = 600, interval = 500) {
  const twin = new Twin();
  const frames: Frame[] = [];
  // Run a real cold start before listening so a new session has a trend.
  for (let i = 0; i <= warmup; i++) frames.push(await twin.tick());
  const server = new WebSocketServer({ host: '127.0.0.1', port, path: '/ws', maxPayload: 512 });
  server.on('connection', (socket, req) => {
    socket.on('error', () => socket.terminate());
    if (
      req.headers.origin &&
      !['http://' + req.headers.host, 'https://' + req.headers.host].includes(req.headers.origin)
    ) {
      socket.close(1008, 'Invalid origin');
      return;
    }
    socket.send(JSON.stringify({ type: 'history', frames }));
    socket.on('message', (bytes) => {
      try {
        const command = JSON.parse(bytes.toString());
        if (validCommand(command)) {
          twin.command(command);
          return;
        }
      } catch {}
      socket.send(JSON.stringify({ type: 'error', message: 'Invalid command' }));
    });
  });
  await once(server, 'listening');
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const frame = await twin.tick();
      if (frames.at(-1)?.ms === frame.ms) frames.pop();
      frames.push(frame);
      if (frames.length > 1801) frames.shift();
      const line = JSON.stringify(frame);
      for (const client of server.clients)
        if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 1e6) client.send(line);
    } catch (e) {
      if (!closed) {
        console.error(e);
        close();
        process.exitCode = 1;
      }
    } finally {
      busy = false;
    }
  }, interval);
  let closed = false;
  function close() {
    closed = true;
    clearInterval(timer);
    for (const client of server.clients) client.terminate();
    server.close();
    twin.close();
  }
  return { server, close };
}
