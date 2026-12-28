// Starts the website and the game server together. Both reload when their files change.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

// the website and the game server trust each other because both know this
const GAME_SECRET = randomBytes(32).toString('hex');
const WEBSITE = 'http://localhost:3100';

const start = (name, port) => {
  const env = { ...process.env, GAME_SECRET, WEBSITE, PORT: String(port) };
  return spawn(`npm run dev -w @boomyard/${name}`, { stdio: 'inherit', shell: true, env });
};
const both = [start('server', 3200), start('web', 3100)];
for (const one of both)
  one.on('exit', (code) => {
    for (const other of both) other.kill();
    process.exit(code ?? 0);
  });
