import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Arena, PROTOCOL, RULES, SIZE, type Fighter, type GameEvent } from '@boomyard/core';
import { ROOM, type Room } from '../src/room.ts';
import { startServer, type GameServer } from '../src/server.ts';
import { FakePlayer, until, wait } from './fake-player.ts';
import { slowWire } from './slow-wire.ts';

let server: GameServer;
before(async () => {
  ROOM.countdown = 0.05;
  server = await startServer({ port: 0, mostFromOne: 60 });
});
after(() => server.close());

const roomOf = (p: FakePlayer): Room => server.rooms.get(p.welcome!.code)!;
const onServer = (p: FakePlayer): Fighter => roomOf(p).match.fighter(p.welcome!.you)!;
/** An empty floor without bots, drops or barrels */
function quiet(p: FakePlayer) {
  const { match } = roomOf(p);
  for (const f of match.fighters) if (f.isBot) Object.assign(f, { respawn: 1e9 });
  for (const m of [match, p.match!]) {
    m.arena.blocks.fill(0, SIZE * SIZE);
    m.barrels.forEach((b) => (b.respawn = Infinity));
  }
  Object.assign(match, { nextDrop: 1e9, nextPower: 1e9 });
  return match;
}
function place(f: Fighter, x: number, z: number, yaw = 0) {
  Object.assign(f, { pos: { x, y: 1.001, z }, vel: { x: 0, y: 0, z: 0 }, yaw, safe: 0, grounded: true });
}
const only = (p: FakePlayer, type: GameEvent['type']) => p.events.filter((e) => e.type === type);

test('two people meet in the same room, and bots fill the other places', async () => {
  const a = await FakePlayer.play(server.port, { mode: 'create', name: 'Aida' });
  const b = await FakePlayer.play(server.port, { mode: 'join', code: a.welcome!.code, name: 'Borya' });
  await until('both in the list', () => a.match!.fighters.some((f) => f.name === 'Borya'));
  assert.notEqual(a.welcome!.you, b.welcome!.you, 'the same fighter was free only once');
  assert.equal(a.match!.me.name, 'YOU');
  assert.equal(b.match!.fighters.find((f) => f.id === a.welcome!.you)!.name, 'Aida');
  assert.equal(roomOf(a).match.fighters.filter((f) => f.isBot).length, 3);

  quiet(a);
  place(onServer(a), 20, 44);
  place(onServer(b), 30, 44);
  [a, b].forEach((p) => p.start());
  await wait(400);
  a.hold = { forward: 1, yaw: 0 };
  await wait(500);
  const seen = b.match!.fighter(a.welcome!.you)!;
  assert.ok(seen.pos.z < 43, `B sees A at ${seen.pos.z}`);
  [a, b].forEach((p) => p.leave());
});

test('a rocket from one browser hits the player in the other one', async () => {
  const a = await FakePlayer.play(server.port, { mode: 'create' });
  const b = await FakePlayer.play(server.port, { mode: 'join', code: a.welcome!.code });
  quiet(a);
  place(onServer(a), 20, 44, -Math.PI / 2);
  place(onServer(b), 29, 44, Math.PI / 2);
  a.hold = { yaw: -Math.PI / 2 };
  b.hold = { yaw: Math.PI / 2 };
  [a, b].forEach((p) => p.start());
  await wait(300);
  a.hold.fire = true;
  await until('the hit', () => only(b, 'hit').length && only(a, 'hit').length, 3000);
  a.hold.fire = false;
  await wait(300);
  assert.ok(b.match!.me.hp < 100);
  assert.equal(b.match!.me.hp, onServer(b).hp);
  assert.equal(only(a, 'fired').length, onServer(a).shots, 'every shot is shown once');
  assert.equal(only(b, 'exploded').length, only(a, 'exploded').length);
  [a, b].forEach((p) => p.leave());
});

for (const [name, delay, shake, most] of [
  ['good internet', 10, 5, 0.02],
  ['150 ms of delay that changes all the time', 60, 30, 0.02],
] as const)
  test(`moving feels exact with ${name}`, async () => {
    const wire = await slowWire(server.port, delay, shake);
    const p = await FakePlayer.play(wire.port, { mode: 'create' });
    quiet(p);
    place(onServer(p), 28, 40);
    p.start();
    await wait(700);
    p.corrections = [];
    const { x, z } = p.match!.me.pos;
    p.hold = { forward: 1, yaw: 0.3 };
    await wait(100);
    const moved = Math.hypot(p.match!.me.pos.x - x, p.match!.me.pos.z - z);
    assert.ok(moved > 0.2, `my own fighter moves at once: ${moved}`);
    p.hold = { forward: 1, right: 1, yaw: 0.8, jump: true };
    await wait(700);
    p.hold = { right: -1, yaw: -0.5, dash: true };
    await wait(900);
    const worst = Math.max(...p.corrections);
    if (process.env.SHOW)
      console.log(name, 'worst correction', worst, 'ping', p.match!.ping, 'KB each second', p.bytes / 2400);
    assert.ok(worst < most, `a correction of ${worst} blocks`);
    assert.ok(p.match!.ping >= delay * 2 && p.match!.ping < delay * 2 + shake * 2 + 70, `ping ${p.match!.ping}`);
    p.leave();
    wire.close();
  });

test('others move smoothly on bad internet', async () => {
  const wire = await slowWire(server.port, 60, 40);
  const a = await FakePlayer.play(server.port, { mode: 'create' });
  const b = await FakePlayer.play(wire.port, { mode: 'join', code: a.welcome!.code });
  quiet(a);
  place(onServer(a), 28, 50);
  place(onServer(b), 10, 28);
  [a, b].forEach((p) => p.start());
  await wait(1000);
  a.hold = { forward: 1, yaw: 0 };
  await wait(700);
  const steps: number[] = [];
  let last = b.match!.fighter(a.welcome!.you)!.pos.z;
  b.onTick = () => {
    const { z } = b.match!.fighter(a.welcome!.you)!.pos;
    steps.push(last - z);
    last = z;
  };
  await wait(1200);
  const normal = 8.6 / 60;
  const odd = steps.filter((s) => s < normal * 0.4 || s > normal * 1.7).length;
  assert.ok(steps.length > 50 && odd < steps.length * 0.06, `${odd} of ${steps.length} steps were uneven`);
  [a, b].forEach((p) => p.leave());
  wire.close();
});

test('my own rockets start at once and fly smoothly on bad internet', async () => {
  const wire = await slowWire(server.port, 60, 30);
  const p = await FakePlayer.play(wire.port, { mode: 'create' });
  quiet(p);
  const row = 44;
  for (const m of [roomOf(p).match, p.match!])
    for (let y = 1; y < 9; y++)
      for (let z = row - 4; z < row + 5; z++)
        for (let x = 40; x < 54; x++) m.arena.blocks[x + z * SIZE + y * SIZE * SIZE] = 5;
  place(onServer(p), 14, row + 0.5, -Math.PI / 2);
  p.hold = { yaw: -Math.PI / 2 };
  p.start();
  await wait(700);
  const paths = new Map<number, number[]>();
  p.onTick = () => {
    for (const r of p.match!.rockets) paths.set(r.id, [...(paths.get(r.id) ?? []), r.pos.x]);
  };
  p.hold.fire = true;
  await wait(60);
  assert.equal(p.match!.rockets.length, 1, 'the rocket is there before the server can answer');
  await wait(1500);
  p.hold.fire = false;
  await wait(1600);
  assert.equal(p.match!.rockets.length, 0);
  assert.equal(paths.size, onServer(p).shots, 'one rocket for every shot');
  assert.equal(only(p, 'exploded').length, onServer(p).shots);
  const steps = [...paths.values()].flatMap((path) => path.slice(1).map((x, i) => x - path[i]));
  assert.ok(Math.min(...steps) > (32 / 60) * 0.3, `a rocket almost stopped: ${Math.min(...steps)}`);
  assert.ok(Math.max(...steps) < (32 / 60) * 1.9, `a rocket jumped ${Math.max(...steps)}`);
  p.leave();
  wire.close();
});

test('a connection that hangs for six seconds does not throw you out', async () => {
  const wire = await slowWire(server.port, 20, 10);
  const p = (await FakePlayer.play(wire.port, { mode: 'create' })).start();
  quiet(p);
  await wait(300);
  wire.hang(6000);
  await wait(7000);
  assert.equal(p.problem, '');
  assert.equal(p.closed, false);
  // and it does not give extra speed: both sides agree again
  const [here, there] = [p.match!.me.pos, onServer(p).pos];
  assert.ok(Math.hypot(here.x - there.x, here.z - there.z) < 0.5);
  p.leave();
  wire.close();
});

test('five people fight on different connections, and all of them end with the same arena', async () => {
  const wires = await Promise.all([5, 30, 60, 90, 120].map((delay) => slowWire(server.port, delay, delay / 2)));
  const first = await FakePlayer.play(wires[0].port, { mode: 'create' });
  const { code } = first.welcome!;
  const rest = await Promise.all(wires.slice(1).map((w) => FakePlayer.play(w.port, { mode: 'join', code })));
  const all = [first, ...rest];
  const { match } = roomOf(first);
  all.forEach((p, n) => {
    let time = n * 40;
    p.onTick = () => {
      time++;
      const jump = time % 50 < 25;
      p.hold = {
        forward: 1,
        right: Math.sin(time / 40),
        yaw: time / 45,
        pitch: -0.1,
        fire: true,
        jump,
        dash: time % 90 === 0,
      };
    };
    p.start();
  });
  await wait(4000);
  match.timeLeft = Math.min(match.timeLeft, RULES.edgeTime);
  await wait(5000);
  for (const p of all) p.onTick = () => (p.hold = {});
  await wait(1800);
  // the edge keeps falling, so compare all of them at the same moment
  const solid = (blocks: Uint8Array) => blocks.map((kind) => (kind ? 1 : 0));
  for (const p of all) {
    assert.deepEqual(solid(p.match!.arena.blocks), solid(match.arena.blocks), `${p.welcome!.you} sees other walls`);
    assert.ok(p.match!.fighters.every((f) => Number.isFinite(f.pos.x + f.pos.y + f.pos.z)));
    assert.equal(p.closed, false);
    assert.ok(only(p, 'knockout').length > 0);
  }
  assert.ok(only(first, 'edgeFell').length > 0);
  if (process.env.SHOW)
    for (const p of all)
      console.log(
        'worst correction in a fight',
        Math.max(...p.corrections).toFixed(2),
        'usual',
        [...p.corrections].sort((a, b) => a - b)[Math.floor(p.corrections.length * 0.9)].toFixed(3),
        'ping',
        p.match!.ping,
      );
  all.forEach((p) => p.leave());
  wires.forEach((w) => w.close());
});

test('walls break in the same way for everybody, also for someone who joins later', async () => {
  const a = (await FakePlayer.play(server.port, { mode: 'create' })).start();
  const { match } = roomOf(a);
  match.explode({ x: 24, y: 2, z: 24 }, 3, 0, null);
  match.explode({ x: 10, y: 2, z: 14 }, 4, 0, null);
  await wait(100);
  // events outside of a tick are lost, so do it once more while the match runs
  const step = match.step.bind(match);
  match.step = (inputs) => {
    match.step = step;
    const events = step(inputs);
    match.explode({ x: 32, y: 3, z: 32 }, 4, 0, null);
    return events;
  };
  const late = (await FakePlayer.play(server.port, { mode: 'join', code: a.welcome!.code })).start();
  await until('the explosion', () => only(late, 'exploded').length > 0);
  const count = (blocks: Uint8Array) => blocks.reduce((sum, kind) => sum + (kind ? 1 : 0), 0);
  assert.equal(count(late.match!.arena.blocks), count(match.arena.blocks));
  [a, late].forEach((p) => p.leave());
});

test('sending more controls than time allows does not make anyone faster', async () => {
  const p = await FakePlayer.play(server.port, { mode: 'create' });
  quiet(p);
  place(onServer(p), 28, 54);
  const from = onServer(p).pos.z;
  const row = [1, 0, 0, 0, 0];
  let first = 1;
  const flood = setInterval(() => {
    p.send(JSON.stringify({ t: 'input', first, list: Array(20).fill(row) }));
    first += 20;
  }, 20);
  await wait(1000);
  clearInterval(flood);
  const speed = from - onServer(p).pos.z;
  assert.ok(speed < 8.6 * 1.45, `ran ${speed} blocks in a second`);
  assert.equal(p.closed, false);
  p.leave();
});

test('wrong messages close the connection, and the server keeps running', async () => {
  const join = { t: 'join', v: PROTOCOL, name: 'x', fighter: 'finn', skin: 0, mode: 'quick' };
  const good = [1, 0, 0, 0, 0];
  const bad: unknown[] = [
    'hello',
    '{',
    'null',
    { t: 'win' },
    { t: 'input', first: 1, list: [] },
    { t: 'input', first: 0, list: [good] },
    { t: 'input', first: 1, list: [[1, 0, null, 0, 0]] },
    { t: 'input', first: 1, list: [[1, 0, 1e300, 0, 0]] },
    { t: 'input', first: 1, list: Array(21).fill(good) },
    { t: 'input', first: 1, list: [[1, 0, 0, 0]] },
    join,
    'x'.repeat(5000),
  ];
  await Promise.all(
    bad.map(async (message) => {
      const p = await FakePlayer.play(server.port, { mode: 'create' });
      p.send(typeof message === 'string' ? message : JSON.stringify(message));
      await until(`closing after ${JSON.stringify(message).slice(0, 50)}`, () => p.closed);
    }),
  );
  const flood = await FakePlayer.play(server.port, { mode: 'create' });
  for (let i = 1; i < 600; i++) flood.send(JSON.stringify({ t: 'input', first: i, list: [good] }));
  await until('closing after too many messages', () => flood.closed);
  const health = await fetch(`http://localhost:${server.port}/health`).then((r) => r.json());
  assert.equal(health.ok, true);
});

test('strange names, fighters and codes are cleaned', async () => {
  const p = await FakePlayer.play(server.port, {
    mode: 'create',
    name: '  <b>Zo\u0000ya\n\u202e😀 the very long  ',
    fighter: '__proto__' as 'finn',
    skin: 99,
  });
  const me = p.welcome!.roster.find((s) => s.id === p.welcome!.you)!;
  assert.match(me.name, /^[\p{L}\p{N} _.-]{1,12}$/u);
  assert.equal(me.skin, 0);
  p.leave();
  const nameless = await FakePlayer.play(server.port, { mode: 'create', name: '😀' });
  assert.match(nameless.welcome!.roster.find((s) => !s.bot)!.name, /^Guest \d{3}$/);
  nameless.leave();
});

test('an unknown room, a full room and an old browser get a clear answer', async () => {
  const unknown = new FakePlayer(server.port, { mode: 'join', code: 'ZZZZ' });
  await until('an answer', () => unknown.problem);
  assert.equal(unknown.problem, 'no-room');
  const old = new FakePlayer(server.port, { v: PROTOCOL - 1 });
  await until('an answer', () => old.problem);
  assert.equal(old.problem, 'old-version');
  const first = await FakePlayer.play(server.port, { mode: 'create' });
  const { code } = first.welcome!;
  const four = await Promise.all(
    [1, 2, 3, 4].map(() => FakePlayer.play(server.port, { mode: 'join', code: code.toLowerCase() })),
  );
  assert.equal(new Set([first, ...four].map((p) => p.welcome!.you)).size, 5);
  const sixth = new FakePlayer(server.port, { mode: 'join', code });
  await until('an answer', () => sixth.problem);
  assert.equal(sixth.problem, 'full');
  [first, ...four].forEach((p) => p.leave());
});

test('quick match puts people together and leaves private rooms alone', async () => {
  const secret = await FakePlayer.play(server.port, { mode: 'create' });
  const [a, b] = [await FakePlayer.play(server.port), await FakePlayer.play(server.port)];
  assert.equal(a.welcome!.code, b.welcome!.code);
  assert.notEqual(a.welcome!.code, secret.welcome!.code);
  [secret, a, b].forEach((p) => p.leave());
});

test('after a lost connection you get your place and score back, and a bot plays meanwhile', async () => {
  const a = await FakePlayer.play(server.port, { mode: 'create', name: 'Aida' });
  const { code, token, you } = a.welcome!;
  a.start();
  await wait(100);
  onServer(a).score = 3;
  const room = roomOf(a);
  a.leave();
  await until('the bot', () => room.match.fighter(you)!.isBot);
  const again = await FakePlayer.play(server.port, { mode: 'join', code, token });
  again.start();
  assert.equal(again.welcome!.you, you);
  assert.ok(again.match!.me.score >= 3);
  await until('control again', () => !room.match.fighter(you)!.isBot);
  assert.equal(room.people, 1);

  // the same player in a second tab: the newest one wins
  const second = await FakePlayer.play(server.port, { mode: 'join', code, token });
  await until('the old one closes', () => again.closed);
  assert.equal(again.problem, 'elsewhere');
  assert.equal(room.people, 1);
  [again, second].forEach((p) => p.leave());
});

test('leaving on purpose frees the place at once', async () => {
  const a = await FakePlayer.play(server.port, { mode: 'create' });
  const b = await FakePlayer.play(server.port, { mode: 'join', code: a.welcome!.code });
  const room = roomOf(a);
  a.socket.close(4001);
  await until('the bot', () => room.match.fighter(a.welcome!.you)!.isBot && !room.has(a.welcome!.token));
  await until('the news', () => b.match!.fighter(a.welcome!.you)!.name === a.welcome!.you.toUpperCase());
  b.leave();
});

test('a match ends, everybody sees it, and the next one starts by itself', async () => {
  const a = (await FakePlayer.play(server.port, { mode: 'create' })).start();
  const room = roomOf(a);
  const results = ROOM.results;
  ROOM.results = 0.5;
  a.hold = { forward: 1 };
  await wait(200);
  room.match.timeLeft = 0.05;
  await until('the end', () => only(a, 'over').length === 1);
  await until('the next match', () => a.welcomes === 2);
  ROOM.results = results;
  await wait(400);
  assert.equal(a.match!.over, false);
  assert.ok(a.match!.timeLeft > RULES.matchTime - 5);
  assert.ok(a.match!.ping > 0, 'controls still arrive');
  a.leave();
});

test('an empty room closes', async () => {
  const keep = ROOM.keepPlace;
  ROOM.keepPlace = 10;
  const a = await FakePlayer.play(server.port, { mode: 'create' });
  const { code } = a.welcome!;
  a.leave();
  await until('the room to close', () => !server.rooms.has(code));
  ROOM.keepPlace = keep;
});

test('a private room without bots waits for a friend, and then a new match starts', async () => {
  const a = (await FakePlayer.play(server.port, { mode: 'create', bots: 'none', arena: 'moon' })).start();
  const room = roomOf(a);
  assert.equal(a.welcome!.bots, false);
  assert.equal(a.welcome!.arena, 'moon');
  assert.equal(a.match!.arena.id, 'moon');
  assert.deepEqual(
    room.match.fighters.map((f) => f.isBot),
    Array(5).fill(false),
  );
  assert.equal(a.match!.standings().length, 1, 'nobody else is there');
  await wait(600);
  assert.equal(room.match.timeLeft, RULES.matchTime, 'the time stands still');
  a.hold = { forward: 1 };
  const b = (await FakePlayer.play(server.port, { mode: 'join', code: a.welcome!.code })).start();
  await until('the real match', () => a.welcomes === 2);
  await until('two in the list', () => a.match!.standings().length === 2 && b.match!.standings().length === 2);
  await until('the clock', () => room.match.timeLeft < RULES.matchTime - 0.3);
  assert.equal(b.match!.arena.id, 'moon', 'the maker of the room chose the arena');

  // a friend who leaves is not replaced by a bot
  b.socket.close(4001);
  await until('waiting again', () => a.welcomes === 3 && a.match!.standings().length === 1);
  await wait(300);
  assert.equal(room.match.timeLeft, RULES.matchTime);
  assert.ok(room.match.fighters.every((f) => !f.isBot));
  a.leave();
});

test('without bots, a lost player disappears and comes back with the same score', async () => {
  const a = (await FakePlayer.play(server.port, { mode: 'create', bots: 'none' })).start();
  const { code } = a.welcome!;
  const b = (await FakePlayer.play(server.port, { mode: 'join', code })).start();
  const room = roomOf(a);
  await until('the match', () => a.welcomes === 2);
  onServer(b).score = 4;
  const { you, token } = b.welcome!;
  b.leave();
  await until('gone', () => room.match.fighter(you)!.away && a.match!.standings().length === 1);
  const again = (await FakePlayer.play(server.port, { mode: 'join', code, token })).start();
  await until('back', () => !room.match.fighter(you)!.away && again.match!.me.respawn === 0);
  assert.ok(again.match!.me.score >= 3);
  await until('seen by A', () => a.match!.standings().length === 2);
  [a, again].forEach((p) => p.leave());
});

test('the room uses the bots that its maker asked for, and strange wishes are cleaned', async () => {
  const p = await FakePlayer.play(server.port, { mode: 'create', bots: 'hard', arena: 'city' });
  assert.ok(
    roomOf(p)
      .match.fighters.filter((f) => f.isBot)
      .every((f) => f.skill === 'hard'),
  );
  p.leave();
  const odd = await FakePlayer.play(server.port, {
    mode: 'create',
    bots: 'constructor' as 'easy',
    arena: '__proto__' as 'city',
  });
  assert.ok(
    roomOf(odd)
      .match.fighters.filter((f) => f.isBot)
      .every((f) => f.skill === 'normal'),
  );
  assert.equal(new Arena(odd.welcome!.arena).id, odd.welcome!.arena);
  odd.leave();
});

test('a random room changes its arena after every match', async () => {
  const p = (await FakePlayer.play(server.port, { mode: 'create', arena: 'random' })).start();
  const results = ROOM.results;
  ROOM.results = 0.1;
  const first = p.welcome!.arena;
  await wait(200);
  roomOf(p).match.timeLeft = 0.05;
  await until('the next match', () => p.welcomes === 2);
  ROOM.results = results;
  assert.notEqual(p.welcome!.arena, first);
  await wait(300);
  const solid = (blocks: Uint8Array) => blocks.reduce((sum, kind) => sum + (kind ? 1 : 0), 0);
  assert.ok(solid(p.match!.arena.blocks) > 1500);
  p.leave();
});
