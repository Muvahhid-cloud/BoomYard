// Accounts, sessions, match results and the ranking. Nothing in here knows about web pages, so it is easy to test.
import { createHash, randomBytes } from 'node:crypto';
import { cleanName, FIGHTERS, pointsFor, START_POINTS, titleFor } from '@boomyard/core';
import type { MatchResult, PointsChange } from '@boomyard/core/signed';
import type { Db } from './db.ts';
import { checkPassword, hashPassword } from './password.ts';

export type Player = { id: string; name: string; points: number; wins: number; matches: number };
export type Trouble = 'bad-name' | 'taken' | 'short-password' | 'long-password' | 'easy-password' | 'wrong' | 'wait';
type Done<T> = { ok: true; value: T } | { ok: false; trouble: Trouble };
const fail = (trouble: Trouble) => ({ ok: false, trouble }) as const;
const done = <T>(value: T) => ({ ok: true, value }) as const;

export const SESSION_DAYS = 30;
const PLAYER = 'id, name, points, wins, matches';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const nameKey = (name: string) => name.normalize('NFKC').toLowerCase();

const RESERVED = new Set([
  ...FIGHTERS.flatMap((f) => [f.id, nameKey(f.name)]),
  'you',
  'guest',
  'bot',
  'admin',
  'boomyard',
]);
const EASY = /^(.)\1*$|^(0?123456789?0?|12345678|password\d*|qwerty\w*|qwertyuiop|11223344|iloveyou|boomyard\d*)$/i;

function checkNew(password: string, name: string): Trouble | null {
  if (password.length < 8) return 'short-password';
  if (password.length > 100) return 'long-password';
  return EASY.test(password) || nameKey(password) === nameKey(name) ? 'easy-password' : null;
}

/** Counts this try and says whether there were too many */
async function tooMany(db: Db, limits: [key: string, most: number, minutes: number][]): Promise<boolean> {
  await db.query("DELETE FROM attempts WHERE at < now() - interval '1 day'");
  // written down before counting, so many tries at the same moment do not slip through
  for (const [key] of limits) await db.query('INSERT INTO attempts (key) VALUES ($1)', [hash(key)]);
  for (const [key, most, minutes] of limits) {
    const [{ count }] = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM attempts WHERE key = $1 AND at > now() - $2 * interval '1 minute'",
      [hash(key), minutes],
    );
    if (count > most) return true;
  }
  return false;
}

export async function signUp(db: Db, typed: string, password: string, address: string): Promise<Done<Player>> {
  const name = cleanName(typed);
  const key = nameKey(name);
  // a changed name would surprise the player later, at the login
  if ([...name].length < 3 || name !== typed.trim().normalize('NFC') || RESERVED.has(key) || key.startsWith('guest '))
    return fail('bad-name');
  const trouble = checkNew(password, name);
  if (trouble) return fail(trouble);
  if (await tooMany(db, [[`new:${address}`, 10, 60]])) return fail('wait');
  const [player] = await db.query<Player>(
    `INSERT INTO players (name, name_key, password, points) VALUES ($1, $2, $3, $4)
     ON CONFLICT (name_key) DO NOTHING RETURNING ${PLAYER}`,
    [name, key, await hashPassword(password), START_POINTS],
  );
  return player ? done(player) : fail('taken');
}

let nobody: Promise<string> | undefined;
export async function logIn(db: Db, name: string, password: string, address: string): Promise<Done<Player>> {
  const key = nameKey(cleanName(name));
  const limits: [string, number, number][] = [
    [`login:${key}:${address}`, 10, 15],
    [`login:${address}`, 40, 15],
    [`login:${key}`, 100, 15],
  ];
  if (password.length > 100) return fail('wrong');
  if (await tooMany(db, limits)) return fail('wait');
  const [found] = await db.query<Player & { password: string }>(
    `SELECT ${PLAYER}, password FROM players WHERE name_key = $1`,
    [key],
  );
  // an unknown name takes just as long as a wrong password
  nobody ??= hashPassword(randomBytes(16).toString('hex'));
  const right = await checkPassword(password, found?.password ?? (await nobody));
  if (!found || !right) return fail('wrong');
  const { password: _, ...player } = found;
  return done(player);
}

/** Returns the token for the cookie. The database only gets its hash, so a stolen database opens no accounts. */
export async function startSession(db: Db, playerId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM sessions WHERE expires_at < now()');
  await db.query("INSERT INTO sessions VALUES ($1, $2, now() + $3 * interval '1 day')", [
    hash(token),
    playerId,
    SESSION_DAYS,
  ]);
  return token;
}
export async function playerOf(db: Db, token: string): Promise<Player | null> {
  const [player] = await db.query<Player>(
    `SELECT ${PLAYER} FROM players WHERE id =
     (SELECT player_id FROM sessions WHERE token_hash = $1 AND expires_at > now())`,
    [hash(token)],
  );
  return player ?? null;
}
export const endSession = (db: Db, token: string) =>
  db.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);

/** Also logs out every other device */
export async function changePassword(
  db: Db,
  player: Player,
  old: string,
  next: string,
  address: string,
): Promise<Done<string>> {
  const trouble = checkNew(next, player.name);
  if (trouble) return fail(trouble);
  const login = await logIn(db, player.name, old, address);
  if (!login.ok) return login;
  const saved = await hashPassword(next);
  await db.together(async (query) => {
    await query('UPDATE players SET password = $2 WHERE id = $1', [player.id, saved]);
    await query('DELETE FROM sessions WHERE player_id = $1', [player.id]);
  });
  return done(await startSession(db, player.id));
}

export async function deleteAccount(db: Db, player: Player, password: string, address: string): Promise<Done<null>> {
  const login = await logIn(db, player.name, password, address);
  if (!login.ok) return login;
  await db.query('DELETE FROM players WHERE id = $1', [player.id]);
  return done(null);
}

/** Saves a match and all points together. The same result can arrive twice, but it counts only once. */
export async function saveResult(db: Db, result: MatchResult): Promise<Record<string, PointsChange>> {
  return db.together(async (query) => {
    const changes: Record<string, PointsChange> = {};
    const [fresh] = await query(
      'INSERT INTO matches (id, people) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id',
      [result.id, result.people],
    );
    if (!fresh) {
      const old = await query<PointsChange & { id: string }>(
        `SELECT p.id, m.change, p.points FROM match_players m JOIN players p ON p.id = m.player_id WHERE m.match_id = $1`,
        [result.id],
      );
      for (const { id, change, points } of old) changes[id] = { change, points };
      return changes;
    }
    // locked in a fixed order, so two matches that end together never wait for each other
    const rows = await query<{ id: string; points: number }>(
      'SELECT id, points FROM players WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [result.players.map((p) => p.id)],
    );
    const before = new Map(rows.map((row) => [row.id, row.points]));
    const players = result.players.filter((p) => before.has(p.id)); // an account can be deleted during a match
    for (const p of players) {
      const beaten = players.filter((other) => other.place > p.place).length;
      const old = before.get(p.id)!;
      const points = Math.max(0, old + pointsFor(p.place, beaten));
      const change = points - old;
      await query('INSERT INTO match_players VALUES ($1, $2, $3, $4, $5, $6, $7)', [
        result.id,
        p.id,
        p.fighter,
        p.place,
        p.knockouts,
        p.falls,
        change,
      ]);
      await query('UPDATE players SET points = $2, matches = matches + 1, wins = wins + $3 WHERE id = $1', [
        p.id,
        points,
        p.place === 1 ? 1 : 0,
      ]);
      changes[p.id] = { change, points };
    }
    return changes;
  });
}

export type RankedPlayer = Player & { place: number; title: string };
const ranked = (row: Player & { place: number }): RankedPlayer => ({ ...row, title: titleFor(row.points) });
const RANKED = `SELECT ${PLAYER}, (row_number() OVER (ORDER BY points DESC, wins DESC, id))::int AS place
  FROM players WHERE matches > 0`;

export async function getRanking(db: Db, most = 50): Promise<RankedPlayer[]> {
  const rows = await db.query<Player & { place: number }>(`${RANKED} ORDER BY place LIMIT $1`, [most]);
  return rows.map(ranked);
}
/** Null before the first match */
export async function placeOf(db: Db, id: string): Promise<RankedPlayer | null> {
  const [row] = await db.query<Player & { place: number }>(`SELECT * FROM (${RANKED}) r WHERE id = $1`, [id]);
  return row ? ranked(row) : null;
}

export type OldMatch = {
  id: string;
  fighter: string;
  place: number;
  knockouts: number;
  falls: number;
  change: number;
  ended_at: Date;
};
export const lastMatches = (db: Db, id: string) =>
  db.query<OldMatch>(
    `SELECT m.id, p.fighter, p.place, p.knockouts, p.falls, p.change, m.ended_at
     FROM match_players p JOIN matches m ON m.id = p.match_id
     WHERE p.player_id = $1 ORDER BY m.ended_at DESC LIMIT 10`,
    [id],
  );
