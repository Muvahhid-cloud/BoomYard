import { signNote } from '@boomyard/core/signed';
import { database } from '@/lib/db';
import { ownSecret } from '@/lib/keys';
import { currentPlayer, forgetPlayer } from '@/lib/session';

/** A note for the game server that says who you are. Empty for guests. */
export async function GET() {
  const player = await currentPlayer();
  if (!player) await forgetPlayer(); // the session ended, so the menu must not show the name any more
  const me = player && { id: player.id, name: player.name };
  const ticket = me ? signNote('ticket', me, await ownSecret(await database()), 120) : '';
  return Response.json({ ticket }, { headers: { 'cache-control': 'no-store' } });
}
