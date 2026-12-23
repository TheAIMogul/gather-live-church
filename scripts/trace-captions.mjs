/**
 * Records exactly what OpenAI sends (every transcript delta, per audio connection) next to the
 * caption lines the app publishes, so a caption glitch can be traced to its source.
 *   node scripts/trace-captions.mjs [seconds] [audio.wav] [spoken language: en|es]
 *   CUT=7 cuts the audio connection every 7 seconds. ROLLOVER=600 changes the planned hand-over (seconds).
 * Needs the local Worker running without a setup code. Uses OpenAI for the given number of seconds.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const base = process.env.GATHER_TEST_URL || 'http://127.0.0.1:8791';
const seconds = Number(process.argv[2]) || 60;
const audio = path.resolve(process.argv[3] || 'output/sermon-test.wav');
const spoken = process.argv[4] === 'en' ? 'en' : 'es';
const out = 'reports/upgrade-plan/review';
const slug = `trace-${Math.random().toString(36).slice(2, 7)}`;

const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-features=AudioServiceSandbox', `--use-file-for-fake-audio-capture=${audio}`] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['microphone'], baseURL: base, locale: 'en-US' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__trace = [];
    let connection = 0;
    const Native = window.RTCPeerConnection;
    window.__connections = [];
    window.RTCPeerConnection = class extends Native {
      constructor(...args) { super(...args); window.__connections.push(this); }
      createDataChannel(...args) {
        const channel = super.createDataChannel(...args), id = ++connection;
        channel.addEventListener('message', event => {
          try {
            const data = JSON.parse(event.data);
            if (typeof data.delta === 'string' && data.type !== 'session.output_audio.delta') window.__trace.push({ t: Math.round(performance.now()), from: 'openai', connection: id, type: data.type.replace('session.', '').replace('_transcript.delta', ''), delta: data.delta, event: data });
            else if (data.type !== 'session.output_audio.delta') window.__trace.push({ t: Math.round(performance.now()), from: 'openai-other', connection: id, type: data.type, event: data });
          } catch { /* Not JSON. */ }
        });
        return channel;
      }
    };
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      try { const message = JSON.parse(data); if (message.type === 'commit') window.__trace.push({ t: Math.round(performance.now()), from: 'app', type: 'commit', translation: message.translation, source: message.source }); } catch { /* A ping. */ }
      return send.call(this, data);
    };
  });
  await page.goto(`/?rollover=${process.env.ROLLOVER || 12}`);
  await page.getByPlaceholder('Grace Community').fill('Trace');
  await page.getByPlaceholder('grace', { exact: true }).fill(slug);
  await page.getByPlaceholder('••••••').fill('482913');
  await page.getByRole('button', { name: 'Create my church' }).click();
  await page.getByRole('button', { name: 'Start preaching' }).waitFor();
  if (spoken === 'es') await page.getByLabel("I'm speaking").selectOption('es');
  await page.getByRole('button', { name: 'Start preaching' }).click();
  await page.locator('.stage-tv .roll-body').waitFor({ timeout: 40000 });
  if (process.env.CUT) {
    // Cut the audio connection every few seconds, so each new session starts in the middle of a sentence.
    for (let elapsed = 0; elapsed < seconds; elapsed += Number(process.env.CUT)) {
      await page.waitForTimeout(Number(process.env.CUT) * 1000);
      await page.evaluate(() => { window.__trace.push({ t: Math.round(performance.now()), from: 'test', type: 'cut' }); window.__connections.at(-1).close(); });
    }
  } else await page.waitForTimeout(seconds * 1000);
  const trace = await page.evaluate(() => window.__trace);
  await page.getByRole('button', { name: 'End service' }).click();
  await page.getByRole('button', { name: 'End it' }).click();
  await page.waitForTimeout(800);
  const file = `${out}/caption-trace-${spoken}${process.env.CUT ? '-cuts' : ''}${process.env.TAG || ''}.json`;
  await fs.writeFile(file, JSON.stringify(trace, null, 1));
  console.log(`${trace.length} events saved to ${file}`);
} finally { await browser.close(); }
