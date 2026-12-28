import { signNote } from '@boomyard/core/signed';
import { currentPlayer, forgetPlayer } from '@/lib/session';

/** A note for the game server that says who you are. Empty for guests. */
export async function GET() {
  const player = await currentPlayer();
  const secret = process.env.GAME_SECRET;
  if (!player) await forgetPlayer(); // the session ended, so the menu must not show the name any more
  const ticket = player && secret ? signNote('ticket', { id: player.id, name: player.name }, secret, 120) : '';
  return Response.json({ ticket }, { headers: { 'cache-control': 'no-store' } });
}
