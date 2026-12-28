// Shared by the website tests: starts the built website and opens it in a real browser.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SHOTS = process.env.SHOTS; // a folder for screenshots
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts the game server for online tests */
export function openGameServer(port, env = {}, file = '../server/src/main.ts') {
  const main = path.join(web, file);
  return spawn(process.execPath, [main], { env: { ...process.env, ...env, PORT: String(port) }, stdio: 'ignore' });
}

export async function open(
  port,
  chromeArgs = ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
  gamePort = 3999,
  env = {},
) {
  const site = `http://localhost:${port}`;
  const next = path.join(web, '../../node_modules/next/dist/bin/next');
  const server = spawn(process.execPath, [next, 'start', '-p', String(port)], {
    cwd: web,
    env: { ...process.env, DATABASE_URL: 'memory', ...env, GAME_SERVER: `ws://localhost:${gamePort}` },
    stdio: 'ignore',
  });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      ...chromeArgs,
      '--mute-audio',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
  });
  const close = async () => {
    await browser.close();
    server.kill();
  };

  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(site)
      .then((r) => r.ok)
      .catch(() => false);
    if (!ready) await wait(100);
  }
  if (!ready) {
    await close();
    throw new Error('the website did not start');
  }

  /** A new visitor with empty storage. Every error on the page is collected. */
  async function visit(url, width = 1280, height = 800) {
    const phone = Math.min(width, height) < 600;
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    // every page stays awake, also when another one is in front of it
    await page.emulateFocusedPage(true);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
    await page.goto(site + url, { waitUntil: 'load' });
    return { page, errors, close: () => context.close() };
  }
  async function shot(page, name, options) {
    if (!SHOTS) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...options });
  }
  return { site, visit, shot, close };
}
