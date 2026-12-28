import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { PROTOCOL } from '@boomyard/core';
import { newSecret, publicKey, readNote, Signer, signNote, type MatchResult } from '@boomyard/core/signed';
import { sendResults } from '../src/results.ts';
import { ROOM } from '../src/room.ts';
import { startServer, type GameServer } from '../src/server.ts';
import { FakePlayer, until, wait } from './fake-player.ts';

const SECRET = 'a secret only for this test, 1234567890';
const KEY = publicKey(SECRET);
const ticket = (id: string, name: string, secret = SECRET, seconds = 60) =>
  signNote('ticket', { id, name }, secret, seconds);
let server: GameServer;
let results: MatchResult[] = [];
let answer: 'normal' | 'broken' = 'normal';
before(async () => {
  Object.assign(ROOM, { countdown: 0.05, results: 1, keepPlace: 10 });
  server = await startServer({
    port: 0,
    readTicket: async (note) => readNote('ticket', note, KEY),
    mostFromOne: 50,
    report: async (result) => {
      results.push(result);
      if (answer === 'broken') return null;
      return Object.fromEntries(result.players.map((p) => [p.id, { change: 20 - p.place, points: 1220 - p.place }]));
    },
  });
});
beforeEach(() => {
  results = [];
  answer = 'normal';
});
after(() => server.close());

const roomOf = (p: FakePlayer) => server.rooms.get(p.welcome!.code)!;
const nameOf = (p: FakePlayer) => roomOf(p).match.fighter(p.welcome!.you)!.name;
/** Plays for a moment, and then the time is over */
async function playToTheEnd(p: FakePlayer) {
  await wait(500);
  roomOf(p).match.timeLeft = 0.01;
  await until('the end', () => roomOf(p).match.over);
}
const leave = async (...all: FakePlayer[]) => {
  all.forEach((p) => p.leave());
  await until('empty rooms', () => server.rooms.size === 0);
};

test('a quick match reports signed-in players with their places, and tells them their points', async () => {
  const a = (await FakePlayer.play(server.port, { ticket: ticket('id-a', 'Aida'), name: 'Cheater' })).start();
  const b = (await FakePlayer.play(server.port, { ticket: ticket('id-b', 'Boris'), fighter: 'moss' })).start();
  const guest = (await FakePlayer.play(server.port, { name: 'Zed', fighter: 'tank' })).start();
  assert.equal(nameOf(a), 'Aida', 'the name comes from the ticket');
  roomOf(a).match.fighter(b.welcome!.you)!.score = 50;
  await playToTheEnd(a);
  await until('the news', () => a.points.length && b.points.length);
  assert.equal(results.length, 1);
  assert.equal(results[0].people, 3);
  assert.deepEqual(results[0].players.map((p) => p.id).sort(), ['id-a', 'id-b']);
  const best = results[0].players.find((p) => p.id === 'id-b')!;
  assert.deepEqual([best.place, best.fighter], [1, 'moss']);
  assert.ok(best.knockouts > 40);
  assert.deepEqual(b.points, [{ t: 'points', change: 19, points: 1219 }]);
  assert.equal(guest.points.length, 0);
  await leave(a, b, guest);
});

test('private rooms, and matches that a bot played, bring no points', async () => {
  const a = (await FakePlayer.play(server.port, { mode: 'create', ticket: ticket('id-a', 'Aida') })).start();
  await playToTheEnd(a);
  await wait(200);
  await leave(a);
  const idle = (await FakePlayer.play(server.port, { ticket: ticket('id-a', 'Aida') })).start();
  const was = ROOM.botAfter;
  ROOM.botAfter = 1;
  // it stays connected, but sends nothing
  idle.stop();
  await playToTheEnd(idle);
  await until('the news', () => idle.points.length);
  ROOM.botAfter = was;
  assert.deepEqual(idle.points, [{ t: 'points', missing: 'short' }]);
  assert.equal(results.length, 0);
  await leave(idle);
});

test('false, changed and old tickets only make a guest', async () => {
  const good = ticket('id-a', 'Aida');
  const [body, signed] = good.split('.');
  const other = Buffer.from(body, 'base64url').toString().replace('id-a', 'id-b');
  const result = signNote('result', { id: 'id-a', people: 1, players: [] }, SECRET, 60);
  const bad = [
    ticket('id-a', 'Aida', 'another secret that is long enough too'),
    ticket('id-a', 'Aida', SECRET, -1),
    `${Buffer.from(other).toString('base64url')}.${signed}`,
    `${body}.`,
    `${good}.x`,
    'nonsense',
    result,
  ];
  for (const wrong of bad) {
    assert.equal(readNote('ticket', wrong, KEY), null);
    const p = await FakePlayer.play(server.port, { mode: 'create', ticket: wrong });
    assert.match(nameOf(p), /^Test$/);
    await leave(p);
  }
});

test('the same account in a second window moves there, and does not fight twice', async () => {
  const a = await FakePlayer.play(server.port, { ticket: ticket('id-a', 'Aida') });
  const again = await FakePlayer.play(server.port, { ticket: ticket('id-a', 'Aida'), fighter: 'beans' });
  await until('the old window to close', () => a.closed);
  assert.equal(a.problem, 'elsewhere');
  assert.equal(again.welcome!.you, a.welcome!.you);
  assert.equal(roomOf(again).people, 1);
  await leave(again);
});

test('when the result cannot be saved, the player hears about it and the room goes on', async () => {
  answer = 'broken';
  const a = (await FakePlayer.play(server.port, { ticket: ticket('id-a', 'Aida') })).start();
  await playToTheEnd(a);
  await until('the news', () => a.points.length);
  assert.deepEqual(a.points, [{ t: 'points', missing: 'lost' }]);
  await until('the next match', () => a.welcomes === 2);
  await leave(a);
});

test('results are signed, and sent again when the website has a problem', async () => {
  const seen: (MatchResult | null)[] = [];
  const answers = [503, 200, 400];
  const website = createServer((request, response) => {
    let text = '';
    request.on('data', (part) => (text += part));
    request.on('end', () => {
      seen.push(readNote('result', text, KEY));
      response.writeHead(answers[seen.length - 1]).end('{"id-a":{"change":16,"points":1216}}');
    });
  }).listen(0);
  await until('the website', () => website.listening);
  const send = sendResults(`http://localhost:${(website.address() as AddressInfo).port}`, SECRET, [0, 10, 10]);
  const result = { id: 'm', people: 1, players: [] };
  assert.deepEqual(await send(result), { 'id-a': { change: 16, points: 1216 } });
  assert.deepEqual(seen, [result, result]);
  assert.equal(await send(result), null, 'refused: no more tries');
  assert.equal(seen.length, 3);
  website.close();
});

test('the version of old browsers without a ticket still works', async () => {
  const p = new FakePlayer(server.port, { ticket: undefined, v: PROTOCOL });
  await until('the welcome', () => p.match);
  await leave(p);
});

test('the game server shows its public key, and a new key after a restart is found', async () => {
  let secret = newSecret();
  let asked = 0;
  const website = createServer((_, response) => {
    asked++;
    response.end(JSON.stringify({ key: publicKey(secret) }));
  }).listen(0);
  await until('the website', () => website.listening);
  const signer = new Signer(new URL(`http://localhost:${(website.address() as AddressInfo).port}/api/key`));
  const mine = () => signNote('ticket', { id: 'id-a', name: 'Aida' }, secret, 60);
  assert.equal((await signer.read('ticket', mine()))?.name, 'Aida');
  const stranger = signNote('ticket', { id: 'id-a', name: 'Aida' }, newSecret(), 60);
  for (let i = 0; i < 20; i++) assert.equal(await signer.read('ticket', stranger), null);
  assert.equal(asked, 1, 'false tickets do not make us ask all the time');
  secret = newSecret();
  await wait(2100);
  assert.equal((await signer.read('ticket', mine()))?.name, 'Aida');
  assert.equal(asked, 2);
  website.close();
  const { key } = await fetch(`http://localhost:${server.port}/key`).then((r) => r.json());
  assert.match(key, /^[\w-]{43}$/);
});

test('leaving while the ticket is checked does not keep a place', async () => {
  const slow = await startServer({ port: 0, readTicket: () => wait(200).then(() => null) });
  const p = new FakePlayer(slow.port, { ticket: 'x' });
  await wait(80);
  p.leave();
  await wait(300);
  assert.equal(slow.rooms.size, 0);
  await slow.close();
});
