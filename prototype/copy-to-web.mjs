// Puts the built game where the website can open it: /game/index.html
import fs from 'node:fs';
fs.mkdirSync('../apps/web/public/game', { recursive: true }); fs.writeFileSync('../apps/web/public/game/index.html', fs.readFileSync('dist/index.html', 'utf8').replace('<title>', () => '<link rel="icon" href="/icon.png"><title>')); console.log('game copied to the website');
