// Connects a visitor's cookie with a player in the database. Only for code that runs on the server.
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { ACCOUNT_COOKIE } from './account-name';
import { database, hasDatabase } from './db';
import { endSession, playerOf, SESSION_DAYS, startSession, type Player } from './players';

const COOKIE = 'boomyard-session';
const options = {
  httpOnly: true, // scripts on the page cannot read it
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: SESSION_DAYS * 24 * 60 * 60,
} as const;

/** Who is looking at this page. Null for guests. */
export const currentPlayer = cache(async (): Promise<Player | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token && hasDatabase() ? playerOf(await database(), token) : null;
});

export async function rememberPlayer(player: Player, token?: string) {
  const jar = await cookies();
  jar.set(COOKIE, token ?? (await startSession(await database(), player.id)), options);
  // only the name, so the menu can show it without asking the server
  jar.set(ACCOUNT_COOKIE, player.name, { ...options, httpOnly: false });
}

export async function forgetPlayer() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  jar.delete(COOKIE);
  jar.delete(ACCOUNT_COOKIE);
  if (token && hasDatabase()) await endSession(await database(), token);
}

/** The visitor's internet address, written by the hosting service. Used only to count tries. */
export async function visitorAddress(): Promise<string> {
  const list = await headers();
  return list.get('x-real-ip') ?? list.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
}
