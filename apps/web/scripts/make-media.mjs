// Makes the website's pixel pictures and trailer from the real game.
// Run "npm run build" first, then "npm run media". Another folder can be given to try it out.
import fs from 'node:fs';
import path from 'node:path';
import { open, wait } from '../test/browser.mjs';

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

// Everyone becomes a bot. Four short shots, so the jump back to the start looks like one more cut.
await page.addStyleTag({ content: '.hud { display: none }' });
await page.evaluate(() => {
  boomyard.picture.setMode('best'); // draws 1.25 times bigger: 1280 x 720
  boomyard.restart();
  boomyard.me.isBot = true;
});
await wait(4000);
const { film, still } = await page.evaluate(async () => {
  const MIDDLE = 28;
  const { camera } = boomyard.rig;
  let shot = 0;
  let start = 0;
  let hero = null;
  let eye = null;
  // the last thing that happens to the camera before every picture
  boomyard.rig.finish = () => {
    const t = (performance.now() - start) / 1000;
    const alive = boomyard.match.fighters.filter((f) => f.respawn === 0);
    if (!hero || hero.respawn > 0) hero = alive[shot % Math.max(1, alive.length)] ?? hero;
    boomyard.views.get(boomyard.me.id).root.visible = boomyard.me.respawn === 0;
    if (shot === 0) {
      camera.position.set(MIDDLE + Math.cos(0.5 + t * 0.12) * 33, 15 - t, MIDDLE + Math.sin(0.5 + t * 0.12) * 33);
      camera.lookAt(MIDDLE, 3, MIDDLE);
    } else if (shot === 2) {
      camera.position.set(MIDDLE - 24 + t * 1.6, 9, MIDDLE + 22);
      camera.lookAt(MIDDLE + 2, 2.5, MIDDLE - 2);
    } else if (hero) {
      const at = boomyard.views.get(hero.id).root.position;
      const angle = shot * 1.9 + t * 0.3;
      const wanted = at.clone();
      wanted.x += Math.sin(angle) * 6;
      wanted.y += 3.4;
      wanted.z += Math.cos(angle) * 6;
      eye = eye ? eye.lerp(wanted, 0.07) : wanted;
      camera.position.copy(eye);
      camera.lookAt(at.x, at.y + 1.1, at.z);
    }
    camera.fov = 50;
    camera.updateProjectionMatrix();
  };
  const video = document.querySelector('canvas').captureStream(30);
  const recorder = new MediaRecorder(video, {
    mimeType: 'video/mp4;codecs=avc1.640028',
    videoBitsPerSecond: 3_200_000,
  });
  // the still picture for before the film plays, and for links in chats
  start = performance.now();
  await new Promise((resolve) => setTimeout(resolve, 200));
  const still = await new Promise((resolve) =>
    requestAnimationFrame(() => resolve(document.querySelector('canvas').toDataURL('image/jpeg', 0.86))),
  );
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  for (; shot < 4; shot++) {
    start = performance.now();
    hero = eye = null;
    await new Promise((resolve) => setTimeout(resolve, 2800));
  }
  recorder.stop();
  await stopped;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ film: reader.result, still });
    reader.readAsDataURL(new Blob(parts));
  });
});
save('trailer.mp4', film);
save('poster.jpg', still);
// links in chats want 1200 x 630
const share = await page.evaluate(async (url) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 630 });
  const scale = Math.max(1200 / image.width, 630 / image.height);
  const [width, height] = [image.width * scale, image.height * scale];
  canvas.getContext('2d').drawImage(image, (1200 - width) / 2, (630 - height) / 2, width, height);
  return canvas.toDataURL('image/jpeg', 0.88);
}, still);
save('share.jpg', share);
await close();
console.log(`${Object.keys(pictures).length} pictures and the trailer are in ${out}`, errors);
