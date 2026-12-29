// Films the trailer for the home page in the real game: wide views of the yard, and runs behind a fighter.
// The game's clock stands still between two pictures, so the film is smooth on every computer.
// Run "npm run build" first, then "npm run film". It needs ffmpeg: set FFMPEG when it is not in the PATH.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { open } from '../test/browser.mjs';

const out = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../public/media'));
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
// "wide" looks at the whole yard, "low" too but from the ground, "back" is the other side, "run" follows a fighter
const SHOTS = [
  ['wide', 4],
  ['run', 3.4, 1],
  ['low', 3.8],
  ['run', 3.4, 2],
  ['back', 3.8],
];
const FPS = 60;
fs.mkdirSync(out, { recursive: true });

const h264 = (height, crf, most) => [
  ...['-vf', `scale=-2:${height}:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`],
  ...['-c:v', 'libx264', '-preset', 'medium', '-crf', crf, '-maxrate', most, '-bufsize', most, '-g', String(FPS * 2)],
  ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart'],
];
const lengthOf = (i) => Math.round(SHOTS[i][1] * FPS);
const startOf = (i) => (i ? startOf(i - 1) + lengthOf(i - 1) : 0);
const fileOf = (number) => path.join(pictures, `${String(number).padStart(5, '0')}.jpg`);
const pictures = fs.mkdtempSync(path.join(os.tmpdir(), 'boomyard-film-'));
const ffmpeg = (...args) =>
  new Promise((resolve, reject) => {
    const run = spawn(FFMPEG, ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
    run.once('error', reject);
    run.once('close', (code) => (code ? reject(new Error(`ffmpeg stopped with ${code}`)) : resolve()));
  });
// the pages send every picture here, with its number as the address
const inbox = createServer((request, response) => {
  const parts = [];
  request.on('data', (part) => parts.push(part));
  request.on('end', () => {
    fs.writeFileSync(fileOf(Number(request.url.slice(1))), Buffer.concat(parts));
    response.end();
  });
}).listen(0);

const { visit, close } = await open(3196, [
  '--use-angle=d3d11',
  '--ignore-gpu-blocklist',
  '--force_high_performance_gpu',
]);
/** Opens the game with a clock that only moves when a picture is asked for */
async function studio() {
  const { page, errors } = await visit('/match', 1536, 864);
  page.setDefaultTimeout(0);
  await page.waitForFunction(() => window.boomyard && !document.querySelector('.cover'), { timeout: 60000 });
  await page.addStyleTag({ content: '.hud { display: none }' });
  await page.evaluate(
    (address, FPS) => {
      const game = boomyard;
      const { camera } = game.rig;
      game.picture.setMode('best'); // draws 1.25 times bigger: 1920 x 1080
      const canvas = document.querySelector('canvas');
      const draw = game.picture.render.bind(game.picture);
      const show = game.show;
      let now = performance.now();
      cancelAnimationFrame(game.request);
      window.requestAnimationFrame = () => 0;
      performance.now = () => now;
      let log = null;
      let aim = () => {};
      game.show = (event) => {
        log?.push({ ...event, pos: { ...event.pos }, frame }); // the game may move this position later
        show.call(game, event);
      };
      game.rig.finish = () => aim();
      let frame = 0;
      const next = (visible) => {
        game.picture.render = visible ? draw : () => {};
        game.slow.left = 0;
        now += 1000 / FPS;
        game.frame(now);
        frame++;
      };
      const seedRandom = (seed) => {
        let s = seed;
        Math.random = () => {
          s = (s + 0x6d2b79f5) | 0;
          let t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      };
      const start = (arena, seed) => {
        seedRandom(seed);
        now = 150_000; // at this time the balloon is in the low view
        game.options.arena = arena;
        game.restart();
        game.me.isBot = true;
        game.countdown = 0;
        game.lastFrame = now;
        game.leftover = 1 / 120; // half a step, so rounding never gives a picture none or two of them
        frame = 0;
      };
      // richer colours and deeper shadows, like a graded film
      const paper = Object.assign(document.createElement('canvas'), { width: 1920, height: 1080 });
      const paint = paper.getContext('2d');
      paint.filter = 'contrast(1.16) saturate(1.05)';
      const M = 28; // the middle of the yard
      const wide = {
        wide: (t) => [M + Math.cos(0.5 + t * 0.11) * 33, 15 - t * 0.8, M + Math.sin(0.5 + t * 0.11) * 33, M, 3, M],
        low: (t) => [M - 24 + t * 1.5, 9, M + 22, M + 2, 2.5, M - 2],
        back: (t) => [M + Math.cos(3.75 - t * 0.11) * 32, 11 + t * 0.7, M + Math.sin(3.75 - t * 0.11) * 32, M, 3, M],
      };
      const LONGEST = 19 * FPS; // later, too much of the yard is gone
      const flat = (list) => list.reduce((sum, x) => sum + x, 0) / list.length;
      window.film = async (kind, length, which, number) => {
        aim = () => {};
        game.options.arena = 'yard';
        seedRandom(5);
        game.place = null; // builds the same islands and clouds around the yard for every shot
        game.restart();
        let isle = 0;
        game.scene.traverse((thing) => {
          if (thing.userData.y !== undefined) thing.userData.y = [9, 3, 6][isle++ % 3]; // high enough to be seen
        });
        let best = { score: -Infinity };
        for (const seed of [7, 21, 33].map((n) => n + which * 100)) {
          // plays the match once without pictures, and looks for the best moment
          start('yard', seed);
          const { arena } = game.match;
          const blocks = new Set();
          for (let x = 0; x < 56; x++)
            for (let y = 0; y < 16; y++)
              for (let z = 0; z < 56; z++) if (arena.solid(x, y, z)) blocks.add(`${x},${y},${z}`);
          const solid = (x, y, z) => blocks.has(`${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`);
          log = [];
          const paths = game.match.fighters.map(() => []);
          for (let i = 0; i < LONGEST; i++) {
            next(false);
            game.match.fighters.forEach((f, n) =>
              paths[n].push(f.respawn > 0 ? null : { x: f.pos.x, y: f.pos.y, z: f.pos.z }),
            );
          }
          const events = log.filter((e) => (e.type === 'exploded' && e.by) || (e.type === 'knockout' && !e.fell));
          log = null;
          /** How much happens in the picture, not too close to the start and the end */
          const action = (from, eye, near) => {
            let sum = 0;
            for (const e of events) {
              const i = e.frame - from;
              // a shot must not start inside an explosion
              if (near < 20 && i > -25 && i < 12)
                sum -= Math.hypot(e.pos.x - eye(0)[3], e.pos.z - eye(0)[5]) < 10 ? 20 : 0;
              if (i < 12 || i > length - 25) continue;
              const [x, y, z, lx, ly, lz] = eye(i);
              const to = [e.pos.x - x, e.pos.y - y, e.pos.z - z];
              const look = [lx - x, ly - y, lz - z];
              const far = Math.hypot(...to);
              const middle = (to[0] * look[0] + to[1] * look[1] + to[2] * look[2]) / far / Math.hypot(...look);
              if (middle < 0.86 || far < 3.5) continue;
              sum += (e.type === 'knockout' ? 3 : 1) * Math.min(1, near / far);
            }
            return sum;
          };
          if (wide[kind]) {
            const eye = (i) => wide[kind](i / FPS);
            // the yard should still stand
            for (let from = 2 * FPS; from + length < LONGEST; from += 6) {
              const score = action(from, eye, 24);
              if (score > best.score) best = { score, seed, from, eye };
            }
            continue;
          }
          for (const path of paths)
            for (let from = 2 * FPS; from + length + 20 < LONGEST; from += 15) {
              const part = path.slice(from - 20, from + length + 20);
              if (part.includes(null)) continue;
              let run = 0;
              for (let i = 10; i < part.length; i += 10)
                run += Math.hypot(part[i].x - part[i - 10].x, part[i].z - part[i - 10].z);
              if (run < length * 0.05) continue; // nobody wants to watch somebody standing
              // the whole way is known, so the camera can follow it very smoothly
              const smooth = [];
              for (let i = 0; i < length; i++) {
                const near = part.slice(i, i + 41);
                smooth.push([flat(near.map((p) => p.x)), flat(near.map((p) => p.y)), flat(near.map((p) => p.z))]);
              }
              for (let side = 0; side < 16; side++) {
                const eye = (i) => {
                  const [x, y, z] = smooth[i];
                  const angle = (side / 16) * Math.PI * 2 + (i / FPS) * 0.22;
                  return [x + Math.sin(angle) * 6.6, y + 3.3, z + Math.cos(angle) * 6.6, x, y + 1.2, z];
                };
                let blocked = 0;
                for (let i = 0; i < length && blocked < 8; i += 6) {
                  const [x, y, z, lx, ly, lz] = eye(i);
                  // room around the camera, so it never enters a block
                  for (const [dx, dy, dz] of [
                    [0, 0, 0],
                    [1, 0, 0],
                    [-1, 0, 0],
                    [0, 0, 1],
                    [0, 0, -1],
                    [0, -1, 0],
                  ])
                    if (solid(x + dx, y + dy, z + dz)) blocked += 3;
                  for (let k = 0.1; k < 0.95; k += 0.1)
                    if (solid(x + (lx - x) * k, y + (ly - y) * k, z + (lz - z) * k)) blocked += 0.6;
                }
                if (blocked >= 8) continue;
                const score = action(from, eye, 12) * 1.5 + run * 0.12 - blocked * 1.5;
                if (score > best.score) best = { score, seed, from, eye, blocked };
              }
            }
        }
        // then plays the same match again, and films that moment
        start('yard', best.seed);
        while (frame < best.from) next(false);
        let shot = 0;
        aim = () => {
          const [x, y, z, lx, ly, lz] = best.eye(shot);
          camera.position.set(x, y, z);
          camera.lookAt(lx, ly, lz);
          if (kind === 'run') camera.rotateY(0.1); // the title is on the left
          camera.fov = 50;
          camera.updateProjectionMatrix();
          for (const f of game.match.fighters) {
            const view = game.views.get(f.id);
            view.root.visible = f.respawn === 0;
            view.tag.visible = false;
          }
        };
        for (; shot < length; shot++) {
          next(true);
          paint.drawImage(canvas, 0, 0);
          const picture = await new Promise((resolve) => paper.toBlob(resolve, 'image/jpeg', 0.95));
          await fetch(`${address}/${number + shot}`, { method: 'POST', mode: 'no-cors', body: picture });
        }
        return `score ${best.score.toFixed(1)}, from second ${(best.from / FPS).toFixed(1)}, blocked ${best.blocked ?? 0}`;
      };
    },
    `http://localhost:${inbox.address().port}`,
    FPS,
  );
  return { page, errors };
}
const problems = [];
// three shots at the same time
const filmed = Promise.all(
  [0, 1, 2].map(async (part) => {
    const { page, errors } = await studio();
    for (const [i, [kind, , which = 0]] of SHOTS.entries())
      if (i % 3 === part)
        console.log(kind, await page.evaluate((...a) => film(...a), kind, lengthOf(i), which, startOf(i)));
    problems.push(...errors);
  }),
);
try {
  await filmed;
} catch (error) {
  process.exitCode = 1;
  console.error(error);
}
await close();
inbox.close();
if (process.exitCode) {
  fs.rmSync(pictures, { recursive: true });
  process.exit();
}

console.log('filmed after', Math.round(performance.now() / 1000), 'seconds');
const film = ['-framerate', String(FPS), '-i', path.join(pictures, '%05d.jpg')];
// The still picture before the film plays is its first one. Links in chats want 1200 x 630.
const still = ['-i', fileOf(0), '-q:v', '4', '-vf'];
await ffmpeg(
  ...film,
  ...h264(1080, '25', '5M'),
  path.join(out, 'trailer.mp4'),
  ...h264(720, '26', '2500k'),
  path.join(out, 'trailer-720.mp4'),
);
await ffmpeg(...still, 'scale=1600:900', path.join(out, 'poster.jpg'));
await ffmpeg(...still, 'scale=1200:675,crop=1200:630', path.join(out, 'share.jpg'));
fs.rmSync(pictures, { recursive: true });
console.log(`${startOf(SHOTS.length)} pictures became the film in ${out}`, problems);
