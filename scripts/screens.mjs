/**
 * Walks the whole app in a real browser and saves a screenshot of every screen.
 *   node scripts/screens.mjs          every screen, using the built-in sample sermon (no OpenAI use)
 *   GATHER_TEST_URL=https://your-site GATHER_SETUP_CODE=... node scripts/screens.mjs --live   the same against a deployment
 *   node scripts/screens.mjs --live   also preaches two recorded sermons through OpenAI at the same time, for about a minute
 *   node scripts/screens.mjs --live-only   just the sermons and the screens they need
 * The screens are four independent parts, each with its own throwaway church, walked at the same time in one Chrome.
 * Needs the Worker running. GATHER_TEST_URL defaults to http://127.0.0.1:8791.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const base = process.env.GATHER_TEST_URL || 'http://127.0.0.1:8791';
const liveOnly = process.argv.includes('--live-only'), live = liveOnly || process.argv.includes('--live');
const out = process.env.GATHER_SHOTS || 'reports/one-screen/shots';
// On a deployment that requires a setup code, pass it in GATHER_SETUP_CODE.
const setupCode = process.env.GATHER_SETUP_CODE || '';
const newSlug = () => `${process.env.GATHER_SLUG_PREFIX || 'grace'}-${Math.random().toString(36).slice(2, 7)}`;
const slug = newSlug();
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
/** Creates a church and leaves the laptop on its Start screen. */
async function signUp(room, before) {
  const desk = await open('laptop', { width: 1440, height: 900 }, { locale: 'en-US' });
  await desk.goto('/');
  await desk.getByPlaceholder('Grace Community').fill('Grace Community');
  await desk.getByPlaceholder('grace', { exact: true }).fill(room);
  await desk.getByPlaceholder('••••••').fill(pin);
  if (setupCode) await desk.getByLabel('Setup code').fill(setupCode);
  await before?.(desk);
  await desk.getByRole('button', { name: 'Create my church' }).click();
  await desk.getByRole('button', { name: 'Start preaching' }).waitFor();
  return desk;
}

let churchIsReady; const churchReady = new Promise(resolve => { churchIsReady = resolve; });
async function startScreens() {
  // ----- first visit on the laptop -----
  const desk = await signUp(slug, page => shot(page, '01-laptop-first-visit'));
  churchIsReady();

  // ----- the projector -----
  const screen = await open('big screen', { width: 1440, height: 810 });
  await screen.goto(`/${slug}`);
  await screen.getByText('Bienvenidos').waitFor();
  await shot(screen, '02-big-screen-welcome');

  await desk.getByText('Connected').first().waitFor();
  await desk.getByText('Ready', { exact: true }).waitFor({ timeout: 15000 }).catch(() => problems.push('laptop: translation check never said Ready'));
  await desk.waitForTimeout(800);
  await shot(desk, '03-laptop-start');
  await noSideScroll(desk, 'laptop start');

  // ----- a cable from the sound board -----
  await desk.getByRole('radio', { name: /Sound board or AUX/ }).click();
  await desk.getByText('Which input is the cable in?').waitFor();
  await desk.waitForTimeout(900);
  await shot(desk, '03b-laptop-sound-board');

  // ----- phone as the microphone -----
  await desk.getByRole('radio', { name: /My phone/ }).click();
  await desk.getByText("Scan this with your phone's camera").waitFor();
  await desk.waitForTimeout(600);
  await shot(desk, '04-laptop-pair-phone');
  const pair = await desk.evaluate(async room => (await fetch(`/api/rooms/${room}/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json(), slug);
  const phone = await open('phone mic', { width: 390, height: 844 }, { userAgent: phoneAgent, isMobile: true, hasTouch: true });
  // Keep a handle on the phone's audio connections so the test can cut one.
  await phone.addInitScript(() => { window.__connections = []; const Native = window.RTCPeerConnection; window.RTCPeerConnection = class extends Native { constructor(...args) { super(...args); window.__connections.push(this); } };
    // On slow Wi-Fi the old connection says goodbye after the new one is already up. The phone must not take that for a drop.
    const Socket = window.WebSocket; window.WebSocket = class extends Socket { set onclose(handler) { super.onclose = handler && (event => setTimeout(() => handler.call(this, event), 2500)); } get onclose() { return super.onclose; } };
  });
  await phone.goto(`/${slug}/mic#${pair.code}`);
  await phone.getByRole('button', { name: 'Start preaching' }).waitFor();
  await shot(phone, '05-phone-paired');
  await noSideScroll(phone, 'phone paired');
  await desk.getByText('Phone connected. Tap Start on the phone.').waitFor();
  await shot(desk, '06-laptop-phone-ready');
  await phone.getByRole('button', { name: 'A cable or AUX' }).click();
  await phone.waitForTimeout(900);
  await shot(phone, '05b-phone-cable');
  await noSideScroll(phone, 'phone cable');
  await phone.getByRole('button', { name: 'Its microphone' }).click();
  await desk.getByRole('radio', { name: /This computer/ }).click();
  return { desk, screen, phone };
}
async function setupScreens() {
  // ----- church setup -----
  const desk = await signUp(newSlug());
  await desk.getByRole('button', { name: 'Church setup' }).click();
  await desk.getByRole('heading', { name: 'Church setup' }).waitFor();
  await desk.waitForTimeout(400);
  await desk.screenshot({ path: `${out}/07-laptop-setup.png`, fullPage: true }); console.log('saved 07-laptop-setup');
  await noSideScroll(desk, 'setup');
  await desk.getByRole('radio', { name: 'Wine' }).click();
  await desk.getByLabel('When it says').first().fill('Pastor Mica');
  await desk.getByLabel('Show this instead').first().fill('Pastor Micah');
  await desk.getByLabel('Show this instead').first().blur();
  await desk.getByRole('button', { name: 'Captions', exact: true }).click();
  await shot(desk, '07b-laptop-setup-captions');
  await desk.getByRole('button', { name: 'Verse', exact: true }).click();
  await desk.waitForTimeout(500);
  await shot(desk, '07c-laptop-setup-verse');
}
async function sampleSermon() {
  // ----- sample sermon: every live screen without a microphone -----
  const slug = newSlug(), desk = await signUp(slug);
  const screen = await open('big screen, sample', { width: 1440, height: 810 });
  await screen.goto(`/${slug}`);
  await screen.getByText('Bienvenidos').waitFor();
  const pocketView = await open('link on a phone', { width: 390, height: 844 }, { userAgent: phoneAgent, isMobile: true, hasTouch: true, locale: 'es-MX' });
  await pocketView.goto(`/${slug}`);
  await pocketView.getByText('Bienvenidos').waitFor();
  await shot(pocketView, '08-link-on-a-phone');
  const strip = await open('strip', { width: 1440, height: 810 });
  await strip.goto(`/${slug}/strip`);
  await desk.getByRole('button', { name: 'Church setup' }).click();
  await desk.getByRole('radio', { name: 'Wine' }).click();
  await desk.getByText('Saved', { exact: true }).waitFor();
  await desk.getByRole('button', { name: 'Play a sample sermon' }).click();
  await desk.getByText('A sample sermon is playing').waitFor();
  // People are reading these words. Watch every one of them: none may change size or slide sideways once it is up.
  await screen.locator('.roll-body span').first().waitFor();
  await screen.evaluate(() => {
    const seen = new WeakMap(); window.__moves = { words: 0, sideways: 0, resized: 0 };
    window.__watch = setInterval(() => {
      for (const word of document.querySelectorAll('.roll-body span')) {
        const now = { left: word.offsetLeft, size: getComputedStyle(word).fontSize }, before = seen.get(word);
        if (!before) window.__moves.words++;
        else { if (Math.abs(before.left - now.left) > 1) window.__moves.sideways++; if (before.size !== now.size) window.__moves.resized++; }
        seen.set(word, now);
      }
    }, 40);
  });
  await desk.waitForTimeout(6200);
  await shot(desk, '09-laptop-live-sample');
  await noSideScroll(desk, 'laptop live');
  await shot(screen, '10-big-screen-live');
  await screen.locator('.verse').waitFor({ timeout: 15000 });
  await screen.waitForTimeout(2600);
  await shot(screen, '11-big-screen-verse');
  await shot(desk, '11b-laptop-live-verse');
  await shot(pocketView, '11c-link-on-a-phone-verse');
  await strip.screenshot({ path: `${out}/11d-strip.png`, omitBackground: true }); console.log('saved 11d-strip');
  await screen.locator('.verse').waitFor({ state: 'detached', timeout: 30000 });
  await shot(screen, '11e-big-screen-after-verse');
  const moves = await screen.evaluate(() => { clearInterval(window.__watch); return window.__moves; });
  console.log('words watched on the big screen:', JSON.stringify(moves));
  if (moves.words < 40 || moves.sideways || moves.resized) problems.push(`big screen: words moved while being read ${JSON.stringify(moves)}`);
  await desk.getByRole('button', { name: 'Hide screen' }).click();
  await shot(screen, '12-big-screen-hidden');
  await desk.getByRole('button', { name: 'Show screen' }).click();
  await desk.getByRole('button', { name: 'Pause' }).click();
  await shot(desk, '13-laptop-paused');
  await desk.getByRole('button', { name: 'End service' }).click();
  await desk.getByRole('button', { name: 'End it' }).click();
  await desk.getByRole('button', { name: 'Start preaching' }).waitFor();
}
async function phoneOperator() {
  // ----- running the service from a phone, in Español -----
  await churchReady;
  const pocket = await open('phone operator', { width: 390, height: 844 }, { userAgent: phoneAgent, isMobile: true, hasTouch: true, locale: 'es-MX' });
  await pocket.goto('/');
  await pocket.getByRole('button', { name: 'Mi iglesia ya está configurada' }).click();
  await pocket.getByPlaceholder('grace', { exact: true }).fill(slug);
  await pocket.getByPlaceholder('••••••').fill(pin);
  await pocket.getByRole('button', { name: 'Continuar' }).click();
  await pocket.getByRole('button', { name: 'Comenzar a predicar' }).waitFor();
  await shot(pocket, '14-phone-start-espanol');
  await noSideScroll(pocket, 'phone start');
  await pocket.getByRole('button', { name: 'Configuración' }).click();
  await pocket.getByRole('heading', { name: 'Configuración' }).waitFor();
  await pocket.waitForTimeout(400);
  await pocket.screenshot({ path: `${out}/15-phone-setup-espanol.png`, fullPage: true }); console.log('saved 15-phone-setup-espanol');
  await noSideScroll(pocket, 'phone setup');
  await pocket.close();
}

async function phoneSermon({ desk, screen, phone }) {
  // ----- the real thing: a recorded English sermon, translated live -----
  const started = Date.now();
  await phone.getByRole('button', { name: 'Start preaching' }).click();
  await phone.getByRole('heading', { name: "You're live" }).waitFor({ timeout: 30000 });
  console.log('phone live after', Date.now() - started, 'ms');
  await desk.getByText('On the big screen now, in Español').waitFor();
  const firstWords = Date.now();
  await screen.locator('.roll-body').waitFor({ timeout: 30000 });
  console.log('first words on the big screen after', Date.now() - firstWords, 'ms of being live');
  await screen.waitForTimeout(6000);
  await shot(screen, '20-live-big-screen');
  await shot(desk, '21-live-laptop');
  await shot(phone, '22-live-phone');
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
}
async function laptopSermon() {
  // ----- second pass: a Spanish sermon through the laptop's own microphone, with a language swap mid-service -----
  const second = await chromium.launch({ headless: true, channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=AudioServiceSandbox', `--use-file-for-fake-audio-capture=${path.resolve('output/sermon-test.wav')}`] });
  try {
    const context = await second.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ['microphone'], baseURL: base, locale: 'en-US' });
    const laptop = await context.newPage();
    laptop.on('pageerror', error => problems.push(`laptop 2: ${error.message}`));
    // ?rollover=12 makes the planned hand-over to a fresh OpenAI session happen every 12 seconds instead of every 25 minutes.
    await laptop.goto('/?rollover=12');
    const slug = newSlug();
    await laptop.getByPlaceholder('Grace Community').fill('Iglesia Gracia');
    await laptop.getByPlaceholder('grace', { exact: true }).fill(slug);
    await laptop.getByPlaceholder('••••••').fill(pin);
    if (setupCode) await laptop.getByLabel('Setup code').fill(setupCode);
    await laptop.getByRole('button', { name: 'Create my church' }).click();
    await laptop.getByRole('button', { name: 'Start preaching' }).waitFor();
    await laptop.getByLabel("I'm speaking").selectOption('es');
    await laptop.getByText('Hearing you').waitFor({ timeout: 15000 });
    await shot(laptop, '30-laptop-start-hearing-you');
    const pressed = Date.now();
    await laptop.getByRole('button', { name: 'Start preaching' }).click();
    await laptop.locator('.stage-tv .roll-body').waitFor({ timeout: 40000 });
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

try {
  const start = startScreens().finally(churchIsReady);
  const parts = await Promise.allSettled([start, ...(liveOnly ? [] : [setupScreens(), sampleSermon(), phoneOperator()]), ...(live ? [start.then(phoneSermon), laptopSermon()] : [])]);
  for (const part of parts) if (part.status === 'rejected') throw part.reason;
} catch (error) {
  problems.push(`stopped: ${error.message.split('\n').slice(0, 4).join(' ')}`);
  for (const [index, context] of browser.contexts().entries()) for (const page of context.pages()) await page.screenshot({ path: `${out}/failure-${index}.png` }).catch(() => {});
} finally {
  await browser.close();
}
console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : 'No problems found.');
process.exit(problems.length ? 1 : 0);
