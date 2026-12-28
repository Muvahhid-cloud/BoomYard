import { newSecret, Signer } from '@boomyard/core/signed';
import { sendResults } from './results.ts';
import { startServer } from './server.ts';

// PORT     where to listen
// HOST     0.0.0.0 lets other devices connect. Without it, only this computer can.
// BEHIND_PROXY  1 when a hosting service passes the players on
// ORIGINS  the websites that may connect, with commas between them
// WEBSITE  knows the players and saves results, like https://boomyard.example. Without it, everybody is a guest.
// GAME_SECRET  any long random text, only for this server. Without it, we make a new one at every start.
const { WEBSITE: website, GAME_SECRET: secret = newSecret() } = process.env;
const signer = website ? new Signer(new URL('/api/key', website)) : null;
void signer?.ask(); // so the first player does not have to wait for it
const port = Number(process.env.PORT ?? 3200);
const origins = (process.env.ORIGINS ?? '').split(',').flatMap((site) => site.trim() || []);
const server = await startServer({
  port,
  host: process.env.HOST,
  origins,
  behindProxy: process.env.BEHIND_PROXY === '1',
  secret,
  readTicket: signer ? (ticket) => signer.read('ticket', ticket) : undefined,
  report: website ? sendResults(website, secret) : undefined,
});
console.log(`The Boomyard game server is ready on port ${server.port}`);

const stop = () => void server.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
