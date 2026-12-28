// Starts the built website and visits it like a person would. Run "npm run build" first.
import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { after, before, test } from 'node:test'; import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 3199, SITE = `http://localhost:${PORT}`, SHOTS = process.env.SHOTS; let server, browser;
before(async () => {
  server = spawn(process.execPath, [path.join(web, '../../node_modules/next/dist/bin/next'), 'start', '-p', String(PORT)], { cwd: web, stdio: 'ignore' });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(SITE)).ok) return; } catch { /* not ready yet */ } await new Promise((r) => setTimeout(r, 100)); } throw new Error('the website did not start');
});
after(async () => { await browser?.close(); server?.kill(); });

/** A new visitor with empty storage. Every error on the page is collected. */
async function visit(url, width = 1280) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text())); page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.setViewport({ width, height: width < 600 ? 800 : 800, isMobile: width < 600, hasTouch: width < 600 }); await page.goto(SITE + url, { waitUntil: 'load' }); return { page, errors, close: () => context.close() };
}
const chosen = (page) => page.evaluate(() => [...document.querySelectorAll('input:checked')].map((i) => i.parentElement.textContent)), link = (page) => page.$eval('.match .button', (a) => a.getAttribute('href'));

for (const [name, url] of [['home', '/'], ['play', '/play'], ['ranking', '/ranking']]) for (const width of [1280, 768, 390]) test(`${name} fits a ${width} px screen and has no errors`, async () => {
  const { page, errors, close } = await visit(url, width); await page.evaluate(async () => { document.documentElement.style.scrollBehavior = 'auto'; for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page scrolls sideways'); assert.equal(await page.$$eval('h1', (h) => h.length), 1); assert.equal(await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).length), 0, 'a picture is missing'); assert.deepEqual(errors, []);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`), fullPage: true }); } await close();
});
test('picking a fighter changes the match link, and the choice is remembered', async () => {
  const { page, close } = await visit('/play'); assert.equal(await link(page), '/game/index.html?fighter=finn&skin=0&bots=normal');
  await page.evaluate(() => { const pick = (t) => [...document.querySelectorAll('label')].find((l) => l.textContent === t).click(); pick('MOSS'); }); await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent === 'Dragon').click()); await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent === 'Hard').click());
  assert.equal(await link(page), '/game/index.html?fighter=moss&skin=3&bots=hard'); await page.reload(); await page.waitForFunction(() => document.querySelector('.you').textContent.includes('Dragon')); assert.deepEqual(await chosen(page), ['MOSS', 'Dragon', 'Normal']); await close();
});
test('the keyboard alone can choose a fighter', async () => { const { page, close } = await visit('/play'); await page.focus('[name=fighter]:checked'); await page.keyboard.press('ArrowRight'); assert.match(await link(page), /fighter=tank/); await close(); });
test('a skin on the home page opens the lobby with that skin', async () => { const { page, close } = await visit('/'); await page.evaluate(() => document.querySelector('[aria-label="Play as DUCHESS, Vampire"]').click()); await page.waitForSelector('.lobby'); assert.match(await link(page), /fighter=duchess&skin=2/); await close(); });
test('a broken link still gives a working lobby', async () => { const { page, errors, close } = await visit('/play?fighter=%3Cscript%3E&skin=999'); assert.match(await link(page), /fighter=finn&skin=0/); assert.deepEqual(errors, []); await close(); });
test('a wrong address shows the 404 page', async () => { const { page, close } = await visit('/nothing-here'); assert.equal((await fetch(`${SITE}/nothing-here`)).status, 404); assert.match(await page.$eval('h1', (h) => h.textContent), /blown up/); await close(); });
test('Start match opens the game with the chosen skin, and Leave comes back', async () => {
  const { page, errors, close } = await visit('/play?fighter=tank&skin=1'); await Promise.all([page.waitForNavigation(), page.click('.match .button')]); await page.waitForFunction(() => window.__game?.state === 'play'); assert.deepEqual(await page.evaluate(() => [__game.me.id, __game.views.tank.skin.name, __game.match.fighters[0].skill]), ['tank', 'Knight', 'normal']);
  await page.waitForFunction(() => __game.match.timeLeft < 179.5, { timeout: 9000 }); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'game.png') }); await Promise.all([page.waitForNavigation(), page.evaluate(() => document.querySelector('#quit').click())]); assert.equal(new URL(page.url()).pathname, '/play'); assert.deepEqual(errors, []); await close();
});
