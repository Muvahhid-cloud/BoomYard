// Plays real matches in the built website, on a computer and on a phone. Run "npm run build" first.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { open, openGameServer, wait } from './browser.mjs';

let visit, shot, close, gameServer;
before(async () => {
  gameServer = openGameServer(3298); // the lobby wakes it up
  ({ visit, shot, close } = await open(3198, undefined, 3298));
});
after(async () => {
  gameServer.kill();
  await close?.();
});

const LINK = '/match?fighter=tank&skin=1&bots=easy&arena=yard';
const begun = (page) => page.waitForFunction(() => window.boomyard?.match.timeLeft < 179.8, { timeout: 15000 });
const state = (page) => page.evaluate(() => boomyard.state);
const place = (page) => page.evaluate(() => ({ ...boomyard.me.pos }));
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const press = (page, text) =>
  page.evaluate((t) => [...document.querySelectorAll('.menu .button')].find((b) => b.textContent === t).click(), text);
/** The same start every time: no walls, nobody can be hurt, and you stand in the middle */
const prepare = (page) =>
  page.evaluate(() => {
    const { match, me, controls } = boomyard;
    match.arena.blocks.fill(0, 56 * 56); // everything above the floor
    match.barrels.forEach((barrel) => (barrel.respawn = 999));
    match.fighters.forEach((f, i) => {
      f.isBot = false;
      Object.assign(f.pos, f === me ? { x: 28, y: 1.001, z: 28 } : { x: 14 + i * 7, y: 1.001, z: 44 });
      Object.assign(f.vel, { x: 0, y: 0, z: 0 });
    });
    boomyard.arenaView.rebuild(match.arena);
    controls.look.yaw = 0;
  });

test('from the lobby into a match and back, without loading a new page', async () => {
  const { page, errors, close } = await visit('/play?fighter=tank&skin=1');
  await page.waitForFunction(() => !document.querySelector('.preview img')); // the 3D fighter has replaced the picture
  await shot(page, 'lobby-3d');
  await page.evaluate(() => {
    window.samePage = true;
  });
  await page.click('.match .button');
  await page.waitForFunction(() => window.boomyard);
  await shot(page, 'match-intro');
  assert.deepEqual(
    await page.evaluate(() => [
      boomyard.me.id,
      boomyard.views.get('tank').look.hat,
      boomyard.match.fighters[0].skill,
      window.samePage,
    ]),
    ['tank', 'knight', 'normal', true],
  );
  await begun(page);
  await page.evaluate(() => boomyard.pause());
  await page.waitForSelector('.paused');
  await press(page, 'Leave');
  await page.waitForSelector('.lobby');
  assert.equal(await page.evaluate(() => window.boomyard), undefined, 'the game must stop when you leave');
  assert.match(await page.$eval('.match .button', (a) => a.getAttribute('href')), /fighter=tank&skin=1/);
  assert.deepEqual(errors, []);
  await close();
});

test('walk, jump, shoot, pause, finish and play again on a computer', async () => {
  const { page, errors, close } = await visit(LINK, 1366, 768);
  await begun(page);
  await prepare(page);
  const start = await place(page);
  await page.keyboard.down('KeyW');
  await wait(500);
  await shot(page, 'match-run');
  await page.keyboard.up('KeyW');
  assert.ok(far(await place(page), start) > 1, 'W must walk');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => boomyard.me.vel.y > 1, { timeout: 2000 });
  await page.keyboard.up('Space');
  await page.mouse.move(683, 384);
  await page.mouse.down();
  await page.waitForFunction(() => boomyard.match.rockets.some((r) => r.owner === 'tank'), { timeout: 3000 });
  await wait(900);
  await shot(page, 'match-fire');
  await page.mouse.up();

  await page.evaluate(() => boomyard.pause());
  await page.waitForSelector('.paused');
  await shot(page, 'match-paused');
  const stopped = await page.evaluate(() => boomyard.match.timeLeft);
  await wait(300);
  assert.equal(await page.evaluate(() => boomyard.match.timeLeft), stopped, 'time must stand still');
  await press(page, 'Picture: auto');
  await press(page, 'Picture: best');
  assert.deepEqual(await page.evaluate(() => [boomyard.picture.level, localStorage.getItem('boomyard.picture')]), [
    4,
    'fast',
  ]);
  await press(page, 'Picture: fast');
  await press(page, 'Keep going');
  await page.waitForFunction((t) => boomyard.match.timeLeft < t, {}, stopped);

  await page.evaluate(() => {
    boomyard.match.timeLeft = 45.2;
  });
  await wait(1500);
  await shot(page, 'match-edge');
  await wait(2500);
  assert.ok(await page.evaluate(() => boomyard.match.arena.top(1, 28) === 0 || boomyard.match.timeLeft < 43));
  await page.evaluate(() => {
    boomyard.match.timeLeft = 0.05;
  });
  await page.waitForSelector('.over', { timeout: 8000 });
  await wait(600);
  await shot(page, 'match-over');
  assert.equal(await page.$$eval('.over tbody tr', (rows) => rows.length), 5);
  await press(page, 'Play again');
  await page.waitForFunction(() => !document.querySelector('.over'));
  assert.equal(await state(page), 'playing');
  assert.deepEqual(await page.evaluate(() => [Math.ceil(boomyard.match.timeLeft), boomyard.me.score]), [180, 0]);
  assert.deepEqual(errors, []);
  await close();
});

test('walk, turn and shoot with thumbs on a phone', async () => {
  const { page, errors, close } = await visit(LINK, 780, 360);
  await begun(page);
  await prepare(page);
  const start = await place(page);
  const thumb = await page.touchscreen.touchStart(100, 270);
  await thumb.move(100, 220);
  await wait(700);
  await thumb.end();
  assert.ok(far(await place(page), start) > 1, 'the stick must walk');
  const yaw = await page.evaluate(() => boomyard.controls.look.yaw);
  const box = await page.$eval('[data-key=fire]', (b) => {
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  const finger = await page.touchscreen.touchStart(box.x, box.y);
  await finger.move(box.x - 40, box.y);
  await page.waitForFunction(() => boomyard.me.cool > 0.2, { timeout: 3000 });
  await finger.end();
  assert.notEqual(await page.evaluate(() => boomyard.controls.look.yaw), yaw, 'the fire button must also aim');
  await shot(page, 'match-phone');
  await page.evaluate(() => {
    boomyard.match.timeLeft = 0.05;
  });
  await page.waitForSelector('.over', { timeout: 8000 });
  await wait(600);
  await shot(page, 'match-phone-over');
  assert.ok(
    await page.$$eval('.over thead th', (cells) => cells.length === 4 && cells.every((c) => c.offsetWidth > 0)),
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await close();
});

test('a knockout message plays its scene and then leaves', async () => {
  const { page, errors, close } = await visit('/match?fighter=moss&arena=yard');
  await page.waitForFunction(() => window.boomyard?.match.timeLeft < 179.8);
  const scenes = await page.evaluate(() => {
    const { hud } = window.boomyard;
    const name = (id) => id.toUpperCase();
    const seen = (e) => {
      hud.reset();
      hud.knockout(e, name);
      const line = document.querySelector('.feed .plate');
      const has = (part) => !!line.querySelector(part);
      return {
        rocket: has('.rocket'),
        fire: has('.victim .fire'),
        arrow: has('.arrow'),
        faces: line.querySelectorAll('img').length,
      };
    };
    return [
      seen({ by: 'moss', target: 'tank', fell: false }),
      seen({ by: 'moss', target: 'tank', fell: true }),
      seen({ by: null, target: 'tank', fell: false }),
    ];
  });
  assert.deepEqual(scenes, [
    { rocket: true, fire: true, arrow: false, faces: 2 },
    { rocket: false, fire: false, arrow: true, faces: 2 },
    { rocket: false, fire: true, arrow: false, faces: 1 },
  ]);
  await page.evaluate(() => {
    document.querySelector('.feed .plate').id = 'watched';
  });
  await page.waitForFunction(() => !document.querySelector('#watched'), { timeout: 8000 });
  assert.deepEqual(errors, []);
  await close();
});

test('power-ups show a bar while they last, and nothing after that', async () => {
  const { page, errors, close } = await visit('/match?fighter=moss&arena=yard');
  await page.waitForFunction(() => window.boomyard?.match.timeLeft < 179.8);
  await page.evaluate(() => {
    const { match, me } = window.boomyard;
    match.fighters.forEach((f) => (f.isBot = false));
    match.nextDrop = match.nextPower = 1e9;
    for (const power of ['shield', 'jetpack', 'double', 'magnet']) match.givePower(me, power);
  });
  await page.waitForFunction(() => document.querySelectorAll('.powers .plate').length === 4);
  const broken = await page.$$eval('.powers img', (all) => all.filter((i) => i.complete && !i.naturalWidth).length);
  assert.equal(broken, 0);
  await page.keyboard.down('Space');
  await page.waitForFunction(() => window.boomyard.me.flying && window.boomyard.me.powers.jetpack < 2.5);
  await page.keyboard.up('Space');
  await page.evaluate(() => {
    const { match, me } = window.boomyard;
    me.powers.double = me.powers.magnet = me.powers.jetpack = 0.05;
    me.safe = 0;
    me.hp = 100;
    match.explode({ x: me.pos.x, y: me.pos.y + 0.8, z: me.pos.z }, 2, 70, 'tank');
  });
  await page.keyboard.down('Space');
  await page.waitForFunction(() => document.querySelectorAll('.powers .plate').length === 0);
  assert.equal(await page.evaluate(() => window.boomyard.me.hp), 90);
  assert.deepEqual(errors, []);
  await close();
});

test('every arena opens without errors, and a random one changes with every match', async () => {
  const { page, errors, close } = await visit('/match?fighter=moss');
  await page.waitForFunction(() => window.boomyard && !document.querySelector('.cover'));
  const first = await page.evaluate(() => boomyard.match.arena.id);
  const ids = ['yard', 'frost', 'volcano', 'islands', 'moon', 'jungle', 'city', 'pirates'];
  for (const id of ids) {
    await page.evaluate((arena) => {
      boomyard.options.arena = arena;
      boomyard.restart();
    }, id);
    await page.waitForFunction(() => boomyard.match.timeLeft < 179, { timeout: 15000 });
    assert.equal(await page.evaluate(() => boomyard.match.arena.id), id);
    await shot(page, `arena-${id}`);
  }
  await page.evaluate(() => {
    boomyard.options.arena = 'random';
    boomyard.restart();
  });
  assert.notEqual(await page.evaluate(() => boomyard.match.arena.id), 'pirates');
  assert.ok(ids.includes(first));
  // the edge also falls where the ground has holes
  await page.evaluate(() => {
    boomyard.options.arena = 'islands';
    boomyard.restart();
    boomyard.match.timeLeft = 45.2;
  });
  await page.waitForFunction(() => boomyard.match.timeLeft < 40, { timeout: 20000 });
  await page.evaluate(() => (boomyard.match.timeLeft = 0.05));
  await page.waitForSelector('.over', { timeout: 8000 });
  await wait(500);
  await shot(page, 'arena-over');
  assert.deepEqual(errors, []);
  await close();
});

test('a broken match link still starts a match', async () => {
  const { page, errors, close } = await visit('/match?fighter=__proto__&skin=-5&bots=constructor');
  await page.waitForFunction(() => window.boomyard);
  assert.deepEqual(await page.evaluate(() => [boomyard.me.id, boomyard.match.fighters[1].skill]), ['finn', 'normal']);
  assert.deepEqual(errors, []);
  await close();
});

test('a browser without 3D gets an explanation and a way back', async () => {
  const { page, close } = await visit('/play');
  await page.evaluateOnNewDocument(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto(page.url().replace(/\/play.*/, LINK));
  await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'No 3D here');
  assert.ok(await page.$('a[href^="/play"]'));
  await page.goto(page.url().replace(/\/match.*/, '/play'));
  await wait(500);
  assert.ok(await page.$('.preview img'), 'the lobby keeps the pixel picture');
  await close();
});

test('a phone held upright waits until it is turned, and can pause', async () => {
  const { page, errors, close } = await visit(LINK, 390, 780);
  await page.waitForFunction(() => window.boomyard);
  await wait(800);
  await shot(page, 'match-turn');
  assert.ok(await page.$eval('.turn', (el) => el.offsetHeight === innerHeight), 'it must ask to turn the phone');
  assert.equal(await page.evaluate(() => boomyard.match.timeLeft), 180);
  await page.setViewport({ width: 667, height: 330, isMobile: true, hasTouch: true, isLandscape: true });
  await begun(page);
  assert.equal(await page.$eval('.turn', (el) => el.offsetHeight), 0);

  // nothing you need may cover anything else, also on a small phone
  const overlaps = await page.evaluate(() => {
    const names = [
      '.stick',
      '.scores',
      '.clock',
      '.health',
      '.hud > .gun',
      '[data-key=fire]',
      '[data-key=Space]',
      '[data-key=dash]',
      '[data-key=pause]',
    ];
    const boxes = names.map((name) => ({ name, box: document.querySelector(name).getBoundingClientRect() }));
    const problems = boxes
      .filter(({ box: b }) => b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight)
      .map((b) => b.name + ' is outside');
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => {
        if (
          a.box.left < b.box.right &&
          b.box.left < a.box.right &&
          a.box.top < b.box.bottom &&
          b.box.top < a.box.bottom
        )
          problems.push(a.name + ' covers ' + b.name);
      }),
    );
    return problems;
  });
  assert.deepEqual(overlaps, []);
  await page.tap('[data-key=pause]');
  await page.waitForSelector('.paused');
  await shot(page, 'match-phone-paused');
  assert.deepEqual(errors, []);
  await close();
});
