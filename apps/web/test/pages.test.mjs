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
  ['private', '/private'],
  ['invited', '/private?room=BCDF'],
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
  assert.deepEqual(await chosen(page), ['MOSS', 'Dragon', 'Surprise me', 'Normal']);
  await close();
});
test('the arena and the bots go into the links, and the arena is remembered', async () => {
  const { page, errors, close } = await visit('/play');
  const pick = (text, name) =>
    page.evaluate(
      (t, n) =>
        [...document.querySelectorAll('label')]
          .find((l) => l.textContent === t && l.querySelector(`[name=${n}]`))
          .click(),
      text,
      name,
    );
  await page.waitForFunction(() => !document.querySelector('.preview img'));
  assert.equal(await page.$$eval('[name=arena]', (all) => all.length), 9);
  await pick('Moon Base', 'arena');
  assert.match(await link(page), /&bots=normal&arena=moon$/);
  await page.evaluate(() => document.querySelector('.nav a[href="/private"]').click());
  await page.waitForSelector('[name=room-bots]');
  await page.waitForFunction(
    () => document.querySelector('[name=arena]:checked').parentElement.textContent === 'Moon Base',
  );
  await pick('No bots', 'room-bots');
  assert.equal(await link(page), '/match?online=create&fighter=finn&skin=0&bots=none&arena=moon');
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector('[name=arena]:checked').parentElement.textContent === 'Moon Base',
  );
  assert.deepEqual(errors, []);
  await close();
});
test('keys and buttons in the menu make sounds', async () => {
  const { page, errors, close } = await visit('/play');
  await page.waitForFunction(() => !document.querySelector('.preview img')); // React runs
  // counts every sound that starts, by the kind of sound
  await page.evaluate(() => {
    window.sounds = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.sounds++;
      return start.apply(this, args);
    };
  });
  const after = async (what) => {
    const before = await page.evaluate(() => window.sounds);
    await what();
    await new Promise((r) => setTimeout(r, 120));
    return (await page.evaluate(() => window.sounds)) - before;
  };
  assert.equal(await after(() => page.keyboard.press('g')), 1, 'any key');
  assert.equal(await after(() => page.keyboard.press('Tab')), 1);
  await page.focus('[name=fighter]:checked');
  assert.equal(await after(() => page.keyboard.press('ArrowRight')), 1, 'one sound, not two');
  const label = await page.evaluateHandle(() => [...document.querySelectorAll('.places label')][2]);
  await label.scrollIntoView();
  await label.hover();
  assert.equal(await after(() => label.click()), 1, 'a click on a card sounds once');
  assert.deepEqual(errors, []);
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
test('an old invite link still opens the room', async () => {
  const { page, close } = await visit('/play?room=BCDF');
  assert.match(page.url(), /\/private\?room=BCDF$/);
  assert.match(await page.$eval('h1', (h) => h.textContent), /room BCDF/);
  await close();
});
test('the film has no pauses, and plays by itself', async () => {
  const { page, close } = await visit('/');
  await page.waitForFunction(() => document.querySelector('.film').currentTime > 0.5, { timeout: 15000 });
  assert.equal(await page.$eval('.pause', (b) => b.textContent), 'Pause film');
  await close();
});
test('a wrong address shows the 404 page', async () => {
  const { page, close } = await visit('/nothing-here');
  assert.equal((await fetch(`${site}/nothing-here`)).status, 404);
  assert.match(await page.$eval('h1', (h) => h.textContent), /blown up/);
  await close();
});
