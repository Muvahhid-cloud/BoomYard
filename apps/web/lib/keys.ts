import { newSecret, Signer } from '@boomyard/core/signed';
import type { Db } from './db.ts';

/** The private key of this website. The first question makes it, and then it stays in the database. */
export async function ownSecret(db: Db): Promise<string> {
  const read = () => db.query<{ secret: string }>('SELECT secret FROM own_key');
  const [found] = await read();
  if (found) return found.secret;
  // two visitors can come first together, but both get the same key
  await db.query('INSERT INTO own_key (secret) VALUES ($1) ON CONFLICT DO NOTHING', [newSecret()]);
  return (await read())[0].secret;
}

let signer: Signer | undefined;
/** Checks what the game server signed */
export function gameSigner(): Signer {
  const address = (process.env.GAME_SERVER ?? 'ws://localhost:3200').replace(/^ws/, 'http');
  return (signer ??= new Signer(new URL('/key', address)));
}
