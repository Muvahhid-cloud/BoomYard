// Takes two pictures of every arena for the menu, a small one and a big one. Run "npm run build" first. Another folder can be given to try it out.
import fs from 'node:fs';
import path from 'node:path';
import { open } from '../test/browser.mjs';

const out = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../public/media'));
fs.mkdirSync(out, { recursive: true });
const { ARENAS } = await import('../../../packages/core/src/arenas.ts');
const { visit, close } = await open(3195, [
  '--use-angle=d3d11',
  '--ignore-gpu-blocklist',
  '--force_high_performance_gpu',
]);
const pictures = [];
await Promise.all(
  [0, 1].map(async (half) => {
    for (const { id } of ARENAS.filter((_, i) => i % 2 === half)) {
      const { page, errors, close: leave } = await visit(`/match?arena=${id}`, 1536, 864);
      await page.waitForFunction(() => window.boomyard && !document.querySelector('.cover'), { timeout: 60000 });
      const url = await page.evaluate(async () => {
        const game = boomyard;
        const { camera } = game.rig;
        game.picture.setMode('best'); // draws 1.25 times bigger: 1920 x 1080
        let near = false;
        game.rig.finish = () => {
          if (near) camera.position.set(28 + 25, 17, 28 + 31);
          else camera.position.set(28 + 27, 25, 28 + 33);
          camera.lookAt(28, near ? -2 : 1, 28);
          camera.fov = 52;
          camera.updateProjectionMatrix();
        };
        await new Promise((resolve) => setTimeout(resolve, 700));
        const take = (...type) =>
          new Promise((resolve) =>
            requestAnimationFrame(() => resolve(document.querySelector('canvas').toDataURL(...type))),
          );
        const big = await take('image/png');
        near = true;
        // nobody stands half in the picture, and no names
        for (const view of game.views.values()) {
          view.tag.visible = false;
          if (view.root.position.distanceTo(camera.position) < 30) view.root.scale.setScalar(0);
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
        const wide = await take('image/webp', 0.8);
        const image = new Image();
        image.src = big;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 270 });
        const context = canvas.getContext('2d');
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, 480, 270);
        return [wide, canvas.toDataURL('image/jpeg', 0.84)];
      });
      const save = (file, data) => fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
      save(path.join(out, `arena-${id}.jpg`), url[1]);
      save(path.join(out, `arena-${id}-big.webp`), url[0]);
      pictures.push({ id, url: url[1], big: url[0] });
      if (errors.length) console.error(id, errors);
      await leave();
    }
  }),
);
// "Surprise me" shows a slice of every arena
const { page } = await visit('/ranking', 960, 540);
const mix = (urls, width, height, ...type) =>
  page.evaluate(
    async (urls, width, height, type) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const context = canvas.getContext('2d');
      const slice = width / urls.length;
      for (const [i, url] of urls.entries()) {
        const image = new Image();
        image.src = url;
        await image.decode();
        context.drawImage(image, (width - slice) / 2, 0, slice, height, i * slice, 0, slice, height);
      }
      return canvas.toDataURL(...type);
    },
    urls,
    width,
    height,
    type,
  );
const sorted = ARENAS.map(({ id }) => pictures.find((p) => p.id === id));
const write = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));
write(
  'arena-random.jpg',
  await mix(
    sorted.map((p) => p.url),
    480,
    270,
    'image/jpeg',
    0.84,
  ),
);
write(
  'arena-random-big.webp',
  await mix(
    sorted.map((p) => p.big),
    1920,
    1080,
    'image/webp',
    0.8,
  ),
);
await close();
console.log(`${sorted.length + 1} arenas have new pictures in ${out}`);
