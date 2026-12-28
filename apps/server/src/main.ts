import { startServer } from './server.ts';

// PORT     where to listen
// HOST     0.0.0.0 lets other devices connect. Without it, only this computer can.
// BEHIND_PROXY  1 when a hosting service passes the players on
// ORIGINS  the websites that may connect, with commas between them
const port = Number(process.env.PORT ?? 3200);
const origins = (process.env.ORIGINS ?? '').split(',').flatMap((site) => site.trim() || []);
const server = await startServer({
  port,
  host: process.env.HOST,
  origins,
  behindProxy: process.env.BEHIND_PROXY === '1',
});
console.log(`The Boomyard game server is ready on port ${server.port}`);

const stop = () => void server.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
