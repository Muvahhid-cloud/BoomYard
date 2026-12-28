// Makes the website's pictures and trailer from the real game. Run it after "npm run preview".
import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const out = path.resolve('../apps/web/public/media'); fs.mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage(), wait = (n) => new Promise((r) => setTimeout(r, n)), save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64')); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.setViewport({ width: 1280, height: 720 }); await p.goto('file:///' + path.resolve('dist/index.html').replaceAll('\\', '/')); await wait(1500);
const pictures = await p.evaluate(() => Object.fromEntries(Object.entries(__game.pictures).map(([k, c]) => [k, c.toDataURL('image/png')]))); for (const k in pictures) save(`${k}.png`, pictures[k]);
// four short shots, so the jump back to the start looks like one more cut
const film = await p.evaluate(async () => {
  document.querySelector('.site').style.display = 'none'; const { cam } = __game, up = cam.updateProjectionMatrix, M = 28; let eye = null, shot = 0, t0 = performance.now(), hero = null;
  cam.updateProjectionMatrix = function () {
    const t = (performance.now() - t0) / 1000, m = __game.match, alive = m.fighters.filter((f) => f.respawn === 0); if (!hero || hero.respawn > 0) hero = alive[shot % Math.max(1, alive.length)] ?? hero;
    if (shot === 0) { this.position.set(M + Math.cos(0.5 + t * 0.12) * 33, 15 - t, M + Math.sin(0.5 + t * 0.12) * 33); this.lookAt(M, 3, M); this.fov = 48; }
    else if (shot === 2) { this.position.set(M - 24 + t * 1.6, 9, M + 22); this.lookAt(M + 2, 2.5, M - 2); this.fov = 50; }
    else { const v = __game.views[hero.id].root.position, a = hero.yaw * 0 + shot * 1.9 + t * 0.3; const want = v.clone(); want.x += Math.sin(a) * 6; want.y += 3.4; want.z += Math.cos(a) * 6; eye = eye ? eye.lerp(want, 0.07) : want; this.position.copy(eye); this.lookAt(v.x, v.y + 1.1, v.z); this.fov = 52; } up.call(this);
  };
  const c = document.querySelector('#view'), type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9'].find((x) => MediaRecorder.isTypeSupported(x)), rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 3_200_000 }), parts = []; rec.ondataavailable = (e) => parts.push(e.data); const done = new Promise((r) => (rec.onstop = r)); rec.start();
  for (shot = 0; shot < 4; shot++) { t0 = performance.now(); hero = eye = null; await new Promise((r) => setTimeout(r, 2800)); } rec.stop(); await done; const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob(parts, { type })); }); return { type, url };
});
const ext = film.type.includes('mp4') ? 'mp4' : 'webm'; save(`trailer.${ext}`, film.url); await p.evaluate(() => 0); await b.close();
for (const f of fs.readdirSync(out).filter((f) => /trailer/.test(f))) console.log(f, (fs.statSync(path.join(out, f)).size / 1024) | 0, 'KB'); console.log(fs.readdirSync(out).length, 'files', film.type);
