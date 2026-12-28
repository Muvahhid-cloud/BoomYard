// From a new account to a place in the ranking, in a real browser with the real game server.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { signNote } from '@boomyard/core/signed';
import { open, openGameServer } from './browser.mjs';

const GAME_PORT = 3287;
const GAME_SECRET = 'a secret only for this test, 0987654321';
let site, gameServer;
before(async () => {
  const env = { GAME_SECRET, WEBSITE: 'http://localhost:3187' };
  gameServer = openGameServer(GAME_PORT, env, 'test/short-matches.mjs');
  site = await open(3187, undefined, GAME_PORT, env);
});
after(async () => {
  gameServer.kill();
  await site.close();
});

const PASSWORD = 'rocket-over-the-wall';
const words = (page, selector) => page.$eval(selector, (el) => el.textContent);
const says = (page, selector, text) =>
  page.waitForFunction(
    (s, t) => document.querySelector(s)?.textContent.includes(t),
    { timeout: 15000 },
    selector,
    text,
  );
async function enter(page, name, password) {
  await page.waitForSelector('.account-form');
  await page.$eval('[name=name]', (input) => (input.value = ''));
  await page.type('[name=name]', name);
  await page.type('[name=password]', password);
  await page.click('.account-form .button');
}
async function signUp(name, width, height) {
  const visitor = await site.visit('/login?new', width, height);
  await enter(visitor.page, name, PASSWORD);
  await says(visitor.page, '.account h1', name);
  return visitor;
}

test('sign up, win points in a quick match, and stand in the ranking', async () => {
  const { page, errors, close } = await signUp('Әлия');
  await says(page, '.nav nav', 'Әлия');
  const cookies = await page.cookies();
  const session = cookies.find((c) => c.name === 'boomyard-session');
  assert.deepEqual([session.httpOnly, session.secure, session.sameSite], [true, true, 'Lax']);
  await site.shot(page, 'account-new');

  await page.goto(`${site.site}/play`);
  await says(page, '.online', 'You fight as Әлия');
  await page.goto(`${site.site}/match?online=quick&fighter=moss`);
  await says(page, '.over .points', 'You have');
  await site.shot(page, 'points');
  const points = Number((await words(page, '.points')).match(/have (\d+)/)[1]);
  assert.notEqual(points, 1200);

  await page.goto(`${site.site}/ranking`);
  assert.match(await words(page, '.me'), new RegExp(`Әлия \\(you\\).*${points}`));
  await site.shot(page, 'ranking-one', { fullPage: true });
  await page.goto(`${site.site}/account`);
  assert.match(await words(page, '.history tbody'), /MOSS/);
  await site.shot(page, 'account', { fullPage: true });
  assert.deepEqual(errors, []);
  await close();
});

test('wrong passwords, taken names, logging out and deleting', async () => {
  const { page, close } = await signUp('Borya', 390, 844);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await site.shot(page, 'account-phone', { fullPage: true });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Log out').click());
  await says(page, '.nav nav', 'Log in');
  await page.goto(`${site.site}/account`);
  assert.match(page.url(), /\/login$/, 'a guest has no account page');

  await enter(page, 'Borya', 'something-else');
  await says(page, '[role=status]', 'wrong');
  assert.equal(await page.$eval('[name=name]', (i) => i.value), 'Borya', 'the name stays in the form');
  await site.shot(page, 'login-wrong');
  await page.goto(`${site.site}/login?new`);
  await enter(page, 'BORYA', PASSWORD);
  await says(page, '[role=status]', 'taken');
  await page.goto(`${site.site}/login`);
  await enter(page, 'borya', PASSWORD);
  await says(page, '.account h1', 'Borya');

  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  await page.type('details:last-of-type [name=password]', PASSWORD);
  await page.click('details:last-of-type .button');
  await says(page, '.nav nav', 'Log in');
  await page.goto(`${site.site}/login`);
  await enter(page, 'Borya', PASSWORD);
  await says(page, '[role=status]', 'wrong');
  await close();
});

test('nobody can send false results or steal a ticket', async () => {
  const me = '00000000-0000-4000-8000-000000000001';
  const result = { id: me, people: 1, players: [{ id: me, fighter: 'finn', place: 1, knockouts: 9, falls: 0 }] };
  const send = (body) => fetch(`${site.site}/api/results`, { method: 'POST', body }).then((r) => r.status);
  assert.equal(await send(JSON.stringify(result)), 401);
  assert.equal(await send(signNote('result', result, 'a wrong secret that is also long enough', 60)), 401);
  assert.equal(await send(signNote('result', result, GAME_SECRET, -5)), 401);
  assert.equal(await send(signNote('ticket', { id: me, name: 'x' }, GAME_SECRET, 60)), 401, 'a ticket is not a result');
  assert.equal(await send('x'.repeat(100000)), 401);
  assert.equal(await send(signNote('result', result, GAME_SECRET, 60)), 200, 'the right signature works');

  const ticket = await fetch(`${site.site}/api/ticket`);
  assert.deepEqual(await ticket.json(), { ticket: '' });
  assert.equal(ticket.headers.get('access-control-allow-origin'), null);
});
