// Visits every page of the built website like a person would. Run "npm run build" first.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { open, openGameServer } from './browser.mjs';

let site, visit, shot, close, gameServer;
before(async () => {
  gameServer = openGameServer(3299); // the lobby wakes it up
  ({ site, visit, shot, close } = await open(3199, undefined, 3299));
});
after(async () => {
  gameServer.kill();
  await close?.();
});

const chosen = (page) =>
    page.evaluate(() => [...document.querySelectorAll('input:checked')].map((i) => i.parentElement.textContent)),
  link = (page) => page.$eval('.match .button', (a) => a.getAttribute('href'));

for (const [name, url] of [
  ['home', '/'],
  ['play', '/play'],
  ['ranking', '/ranking'],
  ['login', '/login'],
])
  for (const width of [1280, 768, 390])
    test(`${name} fits a ${width} px screen and has no errors`, async () => {
      const { page, errors, close } = await visit(url, width);
      await page.evaluate(async () => {
        document.documentElement.style.scrollBehavior = 'auto';
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 40));
        }
        scrollTo(0, 0);
        // a hidden picture never loads, so nobody should wait for it
        const seen = [...document.images].filter((i) => i.offsetParent);
        await Promise.all(seen.map((i) => i.decode().catch(() => {})));
      });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'the page scrolls sideways',
      );
      assert.equal(await page.$$eval('h1', (h) => h.length), 1);
      assert.equal(
        await page.evaluate(() => [...document.images].filter((i) => i.offsetParent && !i.naturalWidth).length),
        0,
        'a picture is missing',
      );
      assert.deepEqual(errors, []);
      await shot(page, `${name}-${width}`, { fullPage: true });
      await close();
    });
test('picking a fighter changes the match link, and the choice is remembered', async () => {
  const { page, close } = await visit('/play');
  assert.equal(await link(page), '/match?fighter=finn&skin=0&bots=normal');
  await page.evaluate(() => {
    const pick = (t) => [...document.querySelectorAll('label')].find((l) => l.textContent === t).click();
    pick('MOSS');
  });
  await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent === 'Dragon').click());
  await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent === 'Hard').click());
  assert.equal(await link(page), '/match?fighter=moss&skin=3&bots=hard');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('.you').textContent.includes('Dragon'));
  assert.deepEqual(await chosen(page), ['MOSS', 'Dragon', 'Normal']);
  await close();
});
test('the keyboard alone can choose a fighter', async () => {
  const { page, close } = await visit('/play');
  await page.focus('[name=fighter]:checked');
  await page.keyboard.press('ArrowRight');
  assert.match(await link(page), /fighter=tank/);
  await close();
});
test('a skin on the home page opens the lobby with that skin', async () => {
  const { page, close } = await visit('/');
  await page.evaluate(() => document.querySelector('[aria-label="Play as DUCHESS, Vampire"]').click());
  await page.waitForSelector('.lobby');
  assert.match(await link(page), /fighter=duchess&skin=2/);
  await close();
});
test('a broken link still gives a working lobby', async () => {
  const { page, errors, close } = await visit('/play?fighter=%3Cscript%3E&skin=999');
  assert.match(await link(page), /fighter=finn&skin=0/);
  assert.deepEqual(errors, []);
  await close();
});
test('a wrong address shows the 404 page', async () => {
  const { page, close } = await visit('/nothing-here');
  assert.equal((await fetch(`${site}/nothing-here`)).status, 404);
  assert.match(await page.$eval('h1', (h) => h.textContent), /blown up/);
  await close();
});
