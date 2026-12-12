/**
 * Walks the whole app in a real browser and saves a screenshot of every screen.
 *   node scripts/screens.mjs          every screen, using the built-in sample sermon (no OpenAI use)
 *   GATHER_TEST_URL=https://your-site GATHER_SETUP_CODE=... node scripts/screens.mjs --live   the same against a deployment
 *   node scripts/screens.mjs --live   also preaches a recorded sermon through OpenAI for about 40 seconds
 * Needs the Worker running. GATHER_TEST_URL defaults to http://127.0.0.1:8791.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const base = process.env.GATHER_TEST_URL || 'http://127.0.0.1:8791';
const live = process.argv.includes('--live');
const out = process.env.GATHER_SHOTS || 'reports/upgrade-plan/build';
// On a deployment that requires a setup code, pass it in GATHER_SETUP_CODE.
const setupCode = process.env.GATHER_SETUP_CODE || '';
const slug = `${process.env.GATHER_SLUG_PREFIX || 'grace'}-${Math.random().toString(36).slice(2, 7)}`;
const pin = '482913';
const audio = path.resolve('output/sermon-en.wav');
await fs.mkdir(out, { recursive: true });

const browser = await chromium.launch({
  headless: true, channel: 'chrome',
  // Without the last flag, Chrome's sandboxed audio service never answers the fake microphone on macOS.
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=AudioServiceSandbox', ...(live ? [`--use-file-for-fake-audio-capture=${audio}`] : [])],
});
const problems = [];
const phoneAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
async function open(name, viewport, extra = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, permissions: ['microphone'], baseURL: base, ...extra });
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(`${name}: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') problems.push(`${name} console: ${message.text()}`); });
  return page;
}
const shot = async (page, name) => { await page.waitForTimeout(350); await page.screenshot({ path: `${out}/${name}.png` }); console.log('saved', name); };
const noSideScroll = async (page, name) => { if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) problems.push(`${name}: page scrolls sideways`); };

try {
  // ----- first visit on the laptop -----
  const desk = await open('laptop', { width: 1440, height: 900 }, { locale: 'en-US' });
  await desk.goto('/');
  await desk.getByPlaceholder('Grace Community').fill('Grace Community');
  await desk.getByPlaceholder('grace', { exact: true }).fill(slug);
  await desk.getByPlaceholder('••••••').fill(pin);
  if (setupCode) await desk.getByLabel('Setup code').fill(setupCode);
  await shot(desk, '01-laptop-first-visit');
  await desk.getByRole('button', { name: 'Create my church' }).click();
  await desk.getByRole('button', { name: 'Start preaching' }).waitFor();

  // ----- the projector -----
  const screen = await open('big screen', { width: 1440, height: 810 });
  await screen.goto(`/${slug}/screen`);
  await screen.getByText('Bienvenidos.').waitFor();
  await shot(screen, '02-big-screen-welcome');

  await desk.getByText('Connected').first().waitFor();
  await desk.getByText('Ready', { exact: true }).waitFor({ timeout: 15000 }).catch(() => problems.push('laptop: translation check never said Ready'));
  await desk.waitForTimeout(800);
  await shot(desk, '03-laptop-start');
  await noSideScroll(desk, 'laptop start');

  // ----- phone as the microphone -----
  await desk.getByRole('radio', { name: /My phone/ }).click();
  await desk.getByText("Scan this with your phone's camera").waitFor();
  await desk.waitForTimeout(600);
  await shot(desk, '04-laptop-pair-phone');
  const pair = await desk.evaluate(async room => (await fetch(`/api/rooms/${room}/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json(), slug);
  const phone = await open('phone mic', { width: 390, height: 844 }, { userAgent: phoneAgent, isMobile: true, hasTouch: true });
  // Keep a handle on the phone's audio connections so the test can cut one.
  await phone.addInitScript(() => { window.__connections = []; const Native = window.RTCPeerConnection; window.RTCPeerConnection = class extends Native { constructor(...args) { super(...args); window.__connections.push(this); } }; });
  await phone.goto(`/${slug}/mic#${pair.code}`);
  await phone.getByRole('button', { name: 'Start preaching' }).waitFor();
  await shot(phone, '05-phone-paired');
  await noSideScroll(phone, 'phone paired');
  await desk.getByText('Phone connected. Tap Start on the phone.').waitFor();
  await shot(desk, '06-laptop-phone-ready');

  // ----- church setup -----
  await desk.getByRole('radio', { name: /This computer/ }).click();
  await desk.getByRole('button', { name: 'Church setup' }).click();
  await desk.getByRole('heading', { name: 'Church setup' }).waitFor();
  await desk.screenshot({ path: `${out}/07-laptop-setup.png`, fullPage: true }); console.log('saved 07-laptop-setup');

  // ----- sample sermon: every live screen without a microphone -----
  const reader = await open('read-along', { width: 390, height: 844 }, { userAgent: phoneAgent, isMobile: true, hasTouch: true, locale: 'es-MX' });
  await reader.goto(`/${slug}`);
  await reader.getByText('Grace Community').waitFor();
  await shot(reader, '08-phone-read-along-waiting');
  await desk.getByRole('button', { name: 'Play a sample sermon' }).click();
  await desk.getByText('A sample sermon is playing').waitFor();
  await desk.waitForTimeout(9500);
  await shot(desk, '09-laptop-live-sample');
  await shot(screen, '10-big-screen-live');
  await shot(reader, '11-phone-read-along');
  await noSideScroll(reader, 'read-along');
  await desk.getByRole('button', { name: 'Hide screen' }).click();
  await shot(screen, '12-big-screen-hidden');
  await desk.getByRole('button', { name: 'Show screen' }).click();
  await desk.getByRole('button', { name: 'Pause' }).click();
  await shot(desk, '13-laptop-paused');
  await desk.getByRole('button', { name: 'End service' }).click();
  await desk.getByRole('button', { name: 'End it' }).click();
  await desk.getByRole('button', { name: 'Start preaching' }).waitFor();

  // ----- running the service from a phone, in Español -----
  const pocket = await open('phone operator', { width: 390, height: 844 }, { userAgent: phoneAgent, isMobile: true, hasTouch: true, locale: 'es-MX' });
  await pocket.goto('/');
  await pocket.getByRole('button', { name: 'Mi iglesia ya está configurada' }).click();
  await pocket.getByPlaceholder('grace', { exact: true }).fill(slug);
  await pocket.getByPlaceholder('••••••').fill(pin);
  await pocket.getByRole('button', { name: 'Continuar' }).click();
  await pocket.getByRole('button', { name: 'Comenzar a predicar' }).waitFor();
  await shot(pocket, '14-phone-start-espanol');
  await noSideScroll(pocket, 'phone start');
  await pocket.close();

  if (live) {
    // ----- the real thing: a recorded English sermon, translated live -----
    const started = Date.now();
    await phone.getByRole('button', { name: 'Start preaching' }).click();
    await phone.getByRole('heading', { name: "You're live" }).waitFor({ timeout: 30000 });
    console.log('phone live after', Date.now() - started, 'ms');
    await desk.getByText('On the big screen now, in Español').waitFor();
    const firstWords = Date.now();
    await screen.locator('.big-now').waitFor({ timeout: 30000 });
    console.log('first words on the big screen after', Date.now() - firstWords, 'ms of being live');
    await screen.waitForTimeout(6000);
    await shot(screen, '20-live-big-screen');
    await shot(desk, '21-live-laptop');
    await shot(phone, '22-live-phone');
    await shot(reader, '23-live-read-along');
    // The audio connection dies mid-sermon. Nobody touches anything.
    const dropped = Date.now();
    await phone.evaluate(() => window.__connections.at(-1).close());
    await phone.getByRole('heading', { name: 'Reconnecting' }).waitFor({ timeout: 10000 });
    await shot(phone, '24-live-phone-reconnecting');
    await shot(desk, '25-live-laptop-mic-reconnecting');
    await phone.getByRole('heading', { name: "You're live" }).waitFor({ timeout: 40000 });
    console.log('phone back live by itself', Date.now() - dropped, 'ms after the connection died');
    const before = (await desk.evaluate(async room => (await fetch(`/api/rooms/${room}`)).json(), slug)).segments.length;
    await desk.waitForTimeout(9000);
    const state = await desk.evaluate(async room => (await fetch(`/api/rooms/${room}`)).json(), slug);
    console.log('status', state.status, '| lines', state.segments.length, '| new lines after the drop', state.segments.length - before);
    if (state.segments.length <= before) problems.push('no captions arrived after the reconnect');
    for (const segment of state.segments) console.log(' ', segment.kind.padEnd(10), JSON.stringify(segment.translation), '<=', JSON.stringify(segment.source));
    await shot(screen, '26-live-big-screen-later');
    await phone.getByRole('button', { name: 'End' }).click();
    await desk.getByRole('button', { name: 'Start preaching' }).waitFor({ timeout: 15000 });
    await browser.close();

    // ----- second pass: a Spanish sermon through the laptop's own microphone, with a language swap mid-service -----
    const second = await chromium.launch({ headless: true, channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=AudioServiceSandbox', `--use-file-for-fake-audio-capture=${path.resolve('output/sermon-test.wav')}`] });
    try {
      const context = await second.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ['microphone'], baseURL: base, locale: 'en-US' });
      const laptop = await context.newPage();
      laptop.on('pageerror', error => problems.push(`laptop 2: ${error.message}`));
      // ?rollover=12 makes the planned hand-over to a fresh OpenAI session happen every 12 seconds instead of every 25 minutes.
      await laptop.goto('/?rollover=12');
      await laptop.getByRole('button', { name: 'My church is already set up' }).click();
      await laptop.getByPlaceholder('grace', { exact: true }).fill(slug);
      await laptop.getByPlaceholder('••••••').fill(pin);
      await laptop.getByRole('button', { name: 'Continue' }).click();
      await laptop.getByRole('button', { name: 'Start preaching' }).waitFor();
      await laptop.getByLabel("I'm speaking").selectOption('es');
      await laptop.getByText('Hearing you').waitFor({ timeout: 15000 });
      await shot(laptop, '30-laptop-start-hearing-you');
      const pressed = Date.now();
      await laptop.getByRole('button', { name: 'Start preaching' }).click();
      await laptop.locator('.now').waitFor({ timeout: 40000 });
      console.log('laptop microphone: first English words', Date.now() - pressed, 'ms after pressing Start');
      await laptop.waitForTimeout(7000);
      await shot(laptop, '31-laptop-live-own-microphone');
      // Watch three planned hand-overs go by. The microphone should never show anything but Good.
      const micRow = laptop.getByRole('listitem').filter({ hasText: 'Microphone' });
      let wobbles = 0;
      const linesBefore = (await laptop.evaluate(async room => (await fetch(`/api/rooms/${room}`)).json(), slug)).segments.length;
      for (let i = 0; i < 80; i++) { if (!(await micRow.innerText()).includes('Good')) wobbles++; await laptop.waitForTimeout(500); }
      const linesAfter = (await laptop.evaluate(async room => (await fetch(`/api/rooms/${room}`)).json(), slug)).segments.length;
      console.log('40 seconds across planned hand-overs: microphone not Good on', wobbles, 'of 80 checks | new lines', linesAfter - linesBefore);
      if (wobbles > 2) problems.push('the microphone showed a problem during a planned hand-over');
      if (linesAfter <= linesBefore) problems.push('captions stopped during planned hand-overs');
      // The laptop's browser tab reloads mid-sermon (a crash, a sleep, a slip of the hand). Nobody clicks anything.
      const reloaded = Date.now();
      await laptop.reload();
      await laptop.getByRole('listitem').filter({ hasText: 'Microphone' }).getByText('Good').waitFor({ timeout: 30000 });
      console.log('after a page reload mid-service: microphone back to Good by itself in', Date.now() - reloaded, 'ms');
      await laptop.getByRole('button', { name: 'Swap languages' }).click();
      await laptop.getByText('On the big screen now, in Español').waitFor();
      await laptop.getByRole('listitem').filter({ hasText: 'Microphone' }).getByText('Good').waitFor({ timeout: 30000 });
      const after = await laptop.evaluate(async room => (await fetch(`/api/rooms/${room}`)).json(), slug);
      console.log('after swapping languages mid-service: status', after.status, '| microphone back to Good | lines so far', after.segments.length);
      if (after.status !== 'live') problems.push('swapping languages changed the service status');
      for (const segment of after.segments) console.log(' ', segment.kind.padEnd(10), JSON.stringify(segment.translation), '<=', JSON.stringify(segment.source));
      await laptop.getByRole('button', { name: 'End service' }).click();
      await laptop.getByRole('button', { name: 'End it' }).click();
      await laptop.getByRole('button', { name: 'Start preaching' }).waitFor({ timeout: 15000 });
    } finally { await second.close(); }
  }
} catch (error) {
  problems.push(`stopped: ${error.message.split('\n')[0]}`);
  for (const [index, context] of browser.contexts().entries()) for (const page of context.pages()) await page.screenshot({ path: `${out}/failure-${index}.png` }).catch(() => {});
} finally {
  await browser.close();
}
console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : 'No problems found.');
process.exit(problems.length ? 1 : 0);
