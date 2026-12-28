import { database, hasDatabase } from '@/lib/db';
import { gameSigner } from '@/lib/keys';
import { saveResult } from '@/lib/players';

const LONGEST = 5000;

/** The game server sends the end of every quick match to this address. Without the right signature, nothing happens. */
export async function POST(request: Request) {
  if (!hasDatabase()) return new Response('There are no accounts here', { status: 404 });
  const note = await request.text();
  const result = note.length <= LONGEST ? await gameSigner().read('result', note) : null;
  if (!result) return new Response('Wrong signature', { status: 401 });
  try {
    return Response.json(await saveResult(await database(), result));
  } catch (error) {
    console.error('A result was not saved', error);
    return new Response('Try again', { status: 503 });
  }
}
