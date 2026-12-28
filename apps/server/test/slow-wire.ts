// Bad internet for tests: everything that passes through arrives late, and not evenly.
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

export async function slowWire(to: number, delay: number, shake: number, port = 0) {
  const sockets = new Set<Socket>();
  let hangsUntil = 0;
  const pass = (from: Socket, into: Socket) => {
    let free = 0;
    // Timers due at almost the same time can fire in any order, so each one sends the oldest data.
    const waiting: Buffer[] = [];
    from.on('data', (data: Buffer) => {
      // later data never overtakes earlier data, like in real connections
      free = Math.max(free, hangsUntil, performance.now() + delay + Math.random() * shake);
      waiting.push(data);
      setTimeout(() => {
        const oldest = waiting.shift()!;
        if (into.writable) into.write(oldest);
      }, free - performance.now());
    });
    from.on('close', () => setTimeout(() => into.destroy(), delay));
    from.on('error', () => into.destroy());
  };
  const server = createServer((a) => {
    const b = connect(to, 'localhost');
    a.setNoDelay(true);
    b.setNoDelay(true);
    sockets.add(a).add(b);
    pass(a, b);
    pass(b, a);
  });
  await new Promise<void>((resolve) => server.listen(port, 'localhost', resolve));
  const close = () => {
    for (const socket of sockets) socket.destroy();
    server.close();
  };
  /** Nothing gets through for a while, and then everything arrives at once */
  const hang = (ms: number) => (hangsUntil = performance.now() + ms);
  return { port: (server.address() as AddressInfo).port, close, hang };
}
