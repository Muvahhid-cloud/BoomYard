// Makes the website's pixel pictures from the real game.
// Run "npm run build" first, then "npm run media". Another folder can be given to try it out.
import fs from 'node:fs';
import path from 'node:path';
import { open } from '../test/browser.mjs';

const out = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../public/media'));
fs.mkdirSync(out, { recursive: true });
const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));

const { visit, close } = await open(3196, [
  '--use-angle=d3d11',
  '--ignore-gpu-blocklist',
  '--force_high_performance_gpu',
]);
const { page, errors } = await visit('/match', 1024, 576);
await page.waitForFunction(() => window.boomyard?.match.timeLeft < 179.5);
const pictures = await page.evaluate(() => boomyard.pictures());
for (const [name, url] of Object.entries(pictures)) save(`${name}.png`, url);
await close();
console.log(`${Object.keys(pictures).length} pictures are in ${out}`, errors);
