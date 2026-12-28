import { publicKey } from '@boomyard/core/signed';
import { connection } from 'next/server';
import { database, hasDatabase } from '@/lib/db';
import { ownSecret } from '@/lib/keys';

/** Our public key. The game server uses it to check tickets, and everybody may see it. */
export async function GET() {
  await connection();
  if (!hasDatabase()) return new Response('There are no accounts here', { status: 404 });
  return Response.json({ key: publicKey(await ownSecret(await database())) });
}
