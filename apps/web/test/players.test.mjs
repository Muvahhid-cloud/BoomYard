// Accounts, points and the ranking, on a real PostgreSQL that runs inside the test.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { openBuiltIn, update } from '../lib/db.ts';
import * as players from '../lib/players.ts';

let db;
let home = 0;
before(async () => (db = await openBuiltIn()));
after(() => db.close());

const GOOD = 'rocket-over-the-wall';
const address = () => `test-${++home}`; // every try from somewhere else, except where we test exactly that
const join = async (name) => {
  const answer = await players.signUp(db, name, GOOD, address());
  assert.ok(answer.ok, `${name}: ${answer.trouble}`);
  return answer.value;
};
const result = (...list) => ({
  id: randomUUID(),
  people: list.length,
  players: list.map(([player, place]) => ({ id: player.id, fighter: 'finn', place, knockouts: 3, falls: 1 })),
});

test('a new player can log in, in any letter size, and nobody can take the name again', async () => {
  const aida = await join('Aida');
  assert.equal(aida.points, 1200);
  const login = await players.logIn(db, 'AIDA', GOOD, address());
  assert.equal(login.value.id, aida.id);
  assert.equal('password' in login.value, false);
  assert.equal((await players.signUp(db, 'aiDa', GOOD, address())).trouble, 'taken');
  const both = await Promise.all([1, 2].map(() => players.signUp(db, 'Twins', GOOD, address())));
  assert.deepEqual(both.map((b) => b.ok).sort(), [false, true]);
  assert.ok((await players.signUp(db, 'Әлия', GOOD, address())).ok, 'Kazakh letters work');
});

test('bad names and passwords are refused', async () => {
  for (const name of ['', 'ab', 'a'.repeat(13), 'FINN', 'duchess', 'Admin', 'Guest 123', '<b>hi</b>', "x'; DROP"])
    assert.equal((await players.signUp(db, name, GOOD, address())).trouble, 'bad-name', name);
  const tries = { short: 'short-password', aaaaaaaaaaa: 'easy-password', Password1: 'easy-password' };
  tries['12345678'] = tries.Newbieboy = 'easy-password';
  tries['x'.repeat(101)] = 'long-password';
  for (const [password, trouble] of Object.entries(tries))
    assert.equal((await players.signUp(db, 'Newbieboy', password, address())).trouble, trouble, password);
});

test('passwords are saved as slow hashes, and tokens only as hashes', async () => {
  const nur = await join('Nur');
  const token = await players.startSession(db, nur.id);
  const [{ password }] = await db.query('SELECT password FROM players WHERE id = $1', [nur.id]);
  assert.match(password, /^scrypt\$65536\$8\$2\$/);
  const everything = JSON.stringify([
    await db.query('SELECT * FROM players'),
    await db.query('SELECT * FROM sessions'),
  ]);
  assert.ok(!everything.includes(GOOD) && !everything.includes(token));
});

test('wrong logins look the same, and guessing is stopped', async () => {
  await join('Target');
  const from = address();
  assert.equal((await players.logIn(db, 'Nobodyhere', GOOD, address())).trouble, 'wrong');
  const tries = await Promise.all(Array.from({ length: 12 }, () => players.logIn(db, 'Target', 'wrong-one', from)));
  assert.equal(tries.filter((t) => t.trouble === 'wait').length >= 2, true);
  assert.equal((await players.logIn(db, 'Target', GOOD, from)).trouble, 'wait', 'also with the right password');
  assert.ok((await players.logIn(db, 'Target', GOOD, address())).ok, 'the real player elsewhere is not locked out');
});

test('sessions end: by logging out, by time, and by a new password', async () => {
  const dana = await join('Dana');
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => players.startSession(db, dana.id)));
  assert.equal((await players.playerOf(db, a)).name, 'Dana');
  await players.endSession(db, a);
  assert.equal(await players.playerOf(db, a), null);
  assert.equal(await players.playerOf(db, 'made-up'), null);
  const hashes = await db.query('SELECT token_hash FROM sessions WHERE player_id = $1', [dana.id]);
  assert.equal(hashes.length, 2);
  assert.equal((await players.changePassword(db, dana, 'not this', 'another-long-one', address())).trouble, 'wrong');
  const changed = await players.changePassword(db, dana, GOOD, 'another-long-one', address());
  assert.equal(await players.playerOf(db, b), null);
  assert.equal(await players.playerOf(db, c), null);
  assert.equal((await players.playerOf(db, changed.value)).name, 'Dana');
  assert.equal((await players.logIn(db, 'Dana', GOOD, address())).trouble, 'wrong');
  await db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE player_id = $1", [dana.id]);
  assert.equal(await players.playerOf(db, changed.value), null);
});

test('points follow the places, and the same result counts only once', async () => {
  const [win, second, last] = [await join('Winner'), await join('Second'), await join('Last')];
  const match = result([win, 1], [second, 2], [last, 5]);
  const changes = await players.saveResult(db, match);
  assert.deepEqual(changes[win.id], { change: 24, points: 1224 });
  assert.deepEqual(changes[second.id], { change: 12, points: 1212 });
  assert.deepEqual(changes[last.id], { change: -12, points: 1188 });
  assert.deepEqual(await players.saveResult(db, match), changes, 'the second time gives the same answer');
  const list = (await players.getRanking(db)).filter((p) => [win.id, second.id, last.id].includes(p.id));
  assert.deepEqual(
    list.map((p) => [p.name, p.points, p.wins, p.matches, p.title]),
    [
      ['Winner', 1224, 1, 1, 'Bomber'],
      ['Second', 1212, 0, 1, 'Bomber'],
      ['Last', 1188, 0, 1, 'Rookie'],
    ],
  );
  assert.equal((await players.placeOf(db, win.id)).place, 1);
  const [old] = await players.lastMatches(db, win.id);
  assert.deepEqual([old.place, old.knockouts, old.falls, old.change], [1, 3, 1, 24]);
  assert.ok(old.ended_at instanceof Date);
});

test('points never go below zero, and matches that end together do not lose any', async () => {
  const low = await join('Lowest');
  await db.query('UPDATE players SET points = 5 WHERE id = $1', [low.id]);
  assert.deepEqual((await players.saveResult(db, result([low, 5])))[low.id], { change: -5, points: 0 });
  await Promise.all(Array.from({ length: 10 }, () => players.saveResult(db, result([low, 1]))));
  assert.equal((await players.placeOf(db, low.id)).points, 160);
});

test('a broken result saves nothing at all', async () => {
  const eve = await join('Eve');
  const broken = result([eve, 9]);
  await assert.rejects(players.saveResult(db, broken));
  assert.equal((await db.query('SELECT * FROM matches WHERE id = $1', [broken.id])).length, 0);
  assert.equal(await players.placeOf(db, eve.id), null, 'no matches, so not in the ranking');
});

test('a deleted account is gone, and its last match does not break anything', async () => {
  const [gone, stays] = [await join('Goner'), await join('Stayer')];
  await players.saveResult(db, result([gone, 1], [stays, 2]));
  const token = await players.startSession(db, gone.id);
  assert.equal((await players.deleteAccount(db, gone, 'wrong-one', address())).trouble, 'wrong');
  assert.ok((await players.deleteAccount(db, gone, GOOD, address())).ok);
  assert.equal(await players.playerOf(db, token), null);
  assert.equal((await db.query('SELECT * FROM match_players WHERE player_id = $1', [gone.id])).length, 0);
  const changes = await players.saveResult(db, result([gone, 2], [stays, 1]));
  assert.deepEqual(Object.keys(changes), [stays.id]);
});

test('updating a database that is up to date changes nothing', async () => {
  assert.equal(await update(db, (sql) => db.query(sql)), 0);
});
