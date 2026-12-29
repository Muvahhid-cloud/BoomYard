// Plays online with two real browsers, the real website and the real game server.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { open, openGameServer, wait } from './browser.mjs';

const GAME_PORT = 3288;
let site;
let gameServer;
before(async () => {
  gameServer = openGameServer(GAME_PORT);
  site = await open(3188, undefined, GAME_PORT);
});
after(async () => {
  gameServer.kill();
  await site.close();
});

const ready = (page) => page.waitForFunction(() => window.boomyard && !document.querySelector('.cover'));
const text = (page, selector) => page.$eval(selector, (el) => el.textContent);
const names = (page) => page.$$eval('.scores span', (all) => all.map((el) => el.textContent));
const fill = async (page, label, value) => {
  const input = await page.evaluateHandle(
    (words) =>
      [...document.querySelectorAll('.field')].find((f) => f.textContent.includes(words)).querySelector('input'),
    label,
  );
  await input.click({ count: 3 });
  await input.type(value);
};
const click = (page, words) =>
  page.evaluate((w) => {
    [...document.querySelectorAll('a, button')].find((el) => el.textContent.trim() === w).click();
  }, words);

/** The page can only answer clicks when React runs, and then the 3D fighter replaces the picture */
const awake = (page) => page.waitForFunction(() => !document.querySelector('.preview img'));
const choose = (page, name, words) =>
  page.evaluate(
    (n, w) => [...document.querySelectorAll(`[name=${n}]`)].find((i) => i.parentElement.textContent === w).click(),
    name,
    words,
  );

test('a private room without bots waits for a friend', async () => {
  const a = await site.visit('/private');
  await awake(a.page);
  await choose(a.page, 'arena', 'Pirate Bay');
  await choose(a.page, 'room-bots', 'No bots');
  await click(a.page, 'Make a private room');
  await ready(a.page);
  await a.page.waitForSelector('.alone');
  assert.equal((await names(a.page)).length, 1);
  await a.page.waitForFunction(() => window.boomyard.countdown === 0);
  await wait(500);
  await site.shot(a.page, 'online-alone');
  assert.ok((await a.page.evaluate(() => window.boomyard.match.timeLeft)) > 179.9);
  const code = (await text(a.page, '.room')).replace('Room ', '');
  const b = await site.visit(`/match?room=${code}&fighter=tank`, 780, 360);
  await ready(b.page);
  await a.page.waitForFunction(() => !document.querySelector('.alone'));
  assert.deepEqual([(await names(a.page)).length, (await names(b.page)).length], [2, 2]);
  assert.equal(await b.page.evaluate(() => window.boomyard.match.arena.id), 'pirates');
  await a.page.waitForFunction(() => window.boomyard.match.timeLeft < 179, { timeout: 15000 });
  assert.equal(
    await a.page.evaluate(() => [...window.boomyard.views.values()].filter((v) => v.root.visible).length <= 2),
    true,
    'empty places are not drawn',
  );
  await site.shot(a.page, 'online-no-bots');
  await b.page.evaluate(() => window.boomyard.pause());
  await b.page.waitForSelector('.paused');
  await click(b.page, 'Leave');
  await a.page.waitForSelector('.alone');
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.close();
  await b.close();
});

test('two friends meet in a private room, and a refresh keeps the place', async () => {
  const a = await site.visit('/private');
  await fill(a.page, 'Your name', 'Aida');
  await awake(a.page);
  await choose(a.page, 'arena', 'The Yard');
  await site.shot(a.page, 'online-lobby', { fullPage: true });
  await click(a.page, 'Make a private room');
  await ready(a.page);
  await a.page.waitForSelector('.room');
  const code = (await text(a.page, '.room')).replace('Room ', '');
  assert.match(code, /^[B-Z]{4}$/);
  assert.ok(a.page.url().includes(`room=${code}`));

  // the friend opens the invite link and picks the same fighter
  const b = await site.visit(`/private?room=${code}`, 780, 360);
  assert.ok((await text(b.page, 'h1')).includes(code));
  await fill(b.page, 'Your name', 'Борис');
  await click(b.page, 'Join room');
  await ready(b.page);
  await b.page.waitForFunction(() => document.querySelectorAll('.scores .plate').length === 5);
  assert.ok((await names(b.page)).includes('Aida'));
  await a.page.waitForFunction(() => document.querySelector('.scores').textContent.includes('Борис'));
  const ids = await Promise.all([a, b].map(({ page }) => page.evaluate(() => window.boomyard.me.id)));
  assert.notEqual(ids[0], ids[1]);

  // A runs, and B sees it
  await a.page.waitForFunction(() => window.boomyard.countdown === 0 && window.boomyard.me.respawn === 0);
  const place = (page, id) => page.evaluate((who) => ({ ...window.boomyard.match.fighter(who).pos }), id);
  await a.page.keyboard.down('KeyD');
  await wait(700);
  await a.page.keyboard.up('KeyD');
  // the bots keep fighting, so wait for a moment in which both see the same
  let far = Infinity;
  for (let i = 0; i < 40 && far > 0.5; i++) {
    const [mine, seen] = await Promise.all([place(a.page, ids[0]), place(b.page, ids[0])]);
    far = Math.hypot(mine.x - seen.x, mine.y - seen.y, mine.z - seen.z);
    await wait(50);
  }
  assert.ok(far <= 0.5, `they see A ${far} blocks apart`);
  await site.shot(a.page, 'online-a');
  await site.shot(b.page, 'online-phone');

  await a.page.reload();
  await ready(a.page);
  assert.equal(await a.page.evaluate(() => window.boomyard.me.id), ids[0]);
  assert.ok((await names(a.page)).includes('Борис'));

  // the menu does not stop an online match
  const time = () => a.page.evaluate(() => window.boomyard.match.timeLeft);
  await a.page.evaluate(() => window.boomyard.pause());
  await a.page.waitForSelector('.paused');
  await site.shot(a.page, 'online-menu');
  const before = await time();
  await wait(600);
  assert.ok((await time()) < before - 0.3);

  // B leaves, and a bot takes the place at once
  await b.page.evaluate(() => window.boomyard.pause());
  await b.page.waitForSelector('.paused');
  await click(b.page, 'Leave');
  await a.page.waitForFunction(() => !document.querySelector('.scores').textContent.includes('Борис'));
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.close();
  await b.close();
});

test('quick match puts two strangers into the same match', async () => {
  const [a, b] = [
    await site.visit('/match?online=quick&fighter=moss'),
    await site.visit('/match?online=quick&fighter=moss'),
  ];
  await ready(a.page);
  await ready(b.page);
  const people = (page) =>
    page.$$eval('.scores span', (all) => all.filter((el) => /^Guest \d+$/.test(el.textContent)).length);
  await a.page.waitForFunction(() => /Guest \d+/.test(document.querySelector('.scores').textContent));
  assert.deepEqual([await people(a.page), await people(b.page)], [1, 1]);
  assert.equal(await a.page.$('.room'), null);
  assert.deepEqual([...a.errors, ...b.errors], []);
  await a.close();
  await b.close();
});

test('wrong codes get a clear answer', async () => {
  const { page, errors, close } = await site.visit('/private');
  await fill(page, 'Room code', 'AEIO');
  await click(page, 'Join room');
  await page.waitForFunction(() => document.querySelector('#code-help').textContent.includes('four letters'));
  await fill(page, 'Room code', 'zzzz');
  await click(page, 'Join room');
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Room not found');
  await site.shot(page, 'online-no-room');
  await click(page, 'Back');
  await page.waitForSelector('.lobby');
  assert.deepEqual(errors, []);
  await close();
});

test('a sleeping server is explained, and the match starts when it wakes up', async () => {
  gameServer.kill();
  await wait(300);
  // the browser reports every refused connection, so errors are expected here
  const { page, close } = await site.visit('/match?online=quick&fighter=beans');
  await page.waitForFunction(() => document.querySelector('.cover')?.textContent.includes('Waking up'));
  await site.shot(page, 'online-waking');
  gameServer = openGameServer(GAME_PORT);
  await ready(page);
  await page.waitForFunction(() => window.boomyard.match.ping > 0, { timeout: 15000 });
  await close();
});

test('when the server is away, the game says so and comes back by itself', async () => {
  const { page, close } = await site.visit('/match?online=quick&fighter=beans');
  await ready(page);
  gameServer.kill();
  await page.waitForSelector('.offline');
  await site.shot(page, 'online-lost');
  gameServer = openGameServer(GAME_PORT);
  await page.waitForFunction(() => !document.querySelector('.offline'), { timeout: 15000 });
  await page.waitForFunction(() => window.boomyard.countdown === 0 && window.boomyard.match.ping > 0, {
    timeout: 15000,
  });
  await close();
});
