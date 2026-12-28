// Takes connections, checks every message, and puts people into rooms.
import { randomInt } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  CODE_LETTERS,
  PROTOCOL,
  readClientMessage,
  TICK,
  type FighterId,
  type Join,
  type Problem,
  type ServerMessage,
} from '@boomyard/core';
import { readNote } from '@boomyard/core/signed';
import { WebSocketServer, type WebSocket } from 'ws';
import { Room, type Client, type Report } from './room.ts';

export type ServerOptions = {
  port: number;
  host?: string;
  /** Websites that may connect, like https://boomyard.example. Empty allows every website. */ origins?: string[];
  mostRooms?: number;
  /** Connections from one address */ mostFromOne?: number;
  /** The host passes players on, and writes their real address into a header */ behindProxy?: boolean;
  /** Shared with the website. Without it, everybody is a guest. */ secret?: string;
  /** Where results of quick matches go */ report?: Report;
};
export type GameServer = { port: number; rooms: Map<string, Room>; close(): Promise<void> };

/** A browser closes with this number when the player leaves on purpose */
const LEFT = 4001;
const LIMITS = {
  messageSize: 4096, // bytes
  messagesEachSecond: 60,
  /** After a short break in the internet, up to 12 seconds of controls arrive at once */ burst: 360,
  timeToJoin: 5000,
  /** Unsent bytes. More means the connection is far too slow. */ backlog: 512 * 1024,
  aliveCheck: 10000,
  mostConnections: 500,
};

export async function startServer(options: ServerOptions): Promise<GameServer> {
  const { origins = [], mostRooms = 100, mostFromOne = 20, behindProxy = false, secret = '', report } = options;
  const rooms = new Map<string, Room>();
  const fromAddress = new Map<string, number>();

  const http = createServer((request, response) => {
    const found = request.method === 'GET' && request.url === '/health';
    const people = [...rooms.values()].reduce((sum, room) => sum + room.people, 0);
    response.writeHead(found ? 200 : 404, { 'content-type': 'application/json' });
    response.end(JSON.stringify(found ? { ok: true, rooms: rooms.size, people } : { ok: false }));
  });
  const sockets = new WebSocketServer({
    server: http,
    maxPayload: LIMITS.messageSize,
    // Updates look much like the one before. Remembering it makes them about four times smaller.
    perMessageDeflate: { zlibDeflateOptions: { level: 3 }, clientNoContextTakeover: true, threshold: 256 },
    verifyClient: ({ origin }: { origin: string }) => origins.length === 0 || origins.includes(origin),
  });

  function openRoom(isOpen: boolean): Room | null {
    if (rooms.size >= mostRooms) return null;
    let code = '';
    do code = Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
    while (rooms.has(code));
    const room = new Room(code, isOpen, report);
    rooms.set(code, room);
    return room;
  }

  function findRoom(join: Join, member: string | null): Room | Problem {
    const all = [...rooms.values()];
    const mine = all.find((room) => room.has(join.token)) ?? all.find((room) => room.has('', member));
    // an old place counts, but not when somebody asks for a different room
    if (mine && join.mode !== 'create' && (join.mode === 'quick' || mine.code === join.code)) return mine;
    if (join.mode === 'join') return rooms.get(join.code) ?? 'no-room';
    if (join.mode === 'create') return openRoom(false) ?? 'busy';
    const free = [...rooms.values()].filter((room) => room.open && !room.full);
    return free.sort((a, b) => b.people - a.people)[0] ?? openRoom(true) ?? 'busy';
  }

  const alive = new WeakSet<WebSocket>();
  sockets.on('connection', (socket: WebSocket, request: IncomingMessage) => {
    const passedOn = behindProxy
      ? String(request.headers['x-forwarded-for'] ?? '')
          .split(',')[0]
          .trim()
      : '';
    const address = passedOn || (request.socket.remoteAddress ?? '');
    const count = (fromAddress.get(address) ?? 0) + 1;
    fromAddress.set(address, count);
    let room: Room | null = null;
    let id: FighterId | null = null;
    let tokens = LIMITS.burst;
    let last = Date.now();

    const refuse = (problem: Problem) => {
      const message: ServerMessage = { t: 'problem', problem };
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
      socket.close(4000, problem);
    };
    const client: Client = {
      send(text) {
        if (socket.bufferedAmount > LIMITS.backlog) socket.terminate();
        else if (socket.readyState === socket.OPEN) socket.send(text);
      },
      drop: refuse,
    };

    const lateToJoin = setTimeout(() => refuse('bad-message'), LIMITS.timeToJoin);
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
    socket.on('error', () => socket.terminate());
    socket.on('close', (code) => {
      clearTimeout(lateToJoin);
      const left = (fromAddress.get(address) ?? 1) - 1;
      if (left > 0) fromAddress.set(address, left);
      else fromAddress.delete(address);
      if (room && id) code === LEFT ? room.left(id, client) : room.lost(id, client);
    });
    if (count > mostFromOne || sockets.clients.size > LIMITS.mostConnections) return refuse('busy');

    socket.on('message', (data, isBinary) => {
      if (socket.readyState !== socket.OPEN) return;
      const now = Date.now();
      tokens = Math.min(LIMITS.burst, tokens + ((now - last) / 1000) * LIMITS.messagesEachSecond) - 1;
      last = now;
      const message = isBinary || tokens < 0 ? null : readClientMessage(data.toString());
      if (!message) return refuse('bad-message');
      if (message.t === 'input') {
        if (!room || !id) return refuse('bad-message');
        return room.controls(id, message);
      }
      if (room) return refuse('bad-message');
      if (message.v !== PROTOCOL) return refuse('old-version');
      const member = readNote('ticket', message.ticket, secret);
      const found = findRoom(message, member?.id ?? null);
      if (typeof found === 'string') return refuse(found);
      clearTimeout(lateToJoin);
      id = found.join(message, client, member);
      if (!id) return refuse('full');
      room = found;
    });
  });

  // Timers are never exact, so we count how many ticks should have happened by now.
  let due = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    if (now - due > 250) due = now - 250; // the computer slept: do not run a long time at once
    for (; due <= now; due += TICK * 1000)
      for (const [code, room] of rooms) {
        try {
          room.update();
        } catch (error) {
          console.error(`Room ${code} broke and was closed`, error);
          rooms.delete(code);
          continue;
        }
        if (room.empty) rooms.delete(code);
      }
  }, 4);
  const aliveCheck = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.has(socket)) socket.terminate();
      alive.delete(socket);
      if (socket.readyState === socket.OPEN) socket.ping();
    }
  }, LIMITS.aliveCheck);

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port, options.host ?? 'localhost', resolve);
  });
  return {
    port: (http.address() as AddressInfo).port,
    rooms,
    async close() {
      clearInterval(loop);
      clearInterval(aliveCheck);
      for (const socket of sockets.clients) socket.terminate();
      await new Promise((resolve) => http.close(resolve));
    },
  };
}
