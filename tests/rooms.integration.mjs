/** Cost-free checks against a running Worker. No OpenAI calls are made.
 * Run: node tests/rooms.integration.mjs
 * Optional: GATHER_TEST_URL=http://127.0.0.1:8791
 * Each run creates one throwaway church with a random link name.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.GATHER_TEST_URL || 'http://127.0.0.1:8791').origin;
const slug = `test-${Math.random().toString(36).slice(2, 10)}`;
const pin = '482913';

/** One browser: keeps its own session cookie. */
function browser() {
  let cookie = '';
  async function request(path, { method = 'GET', body } = {}) {
    const headers = { Origin: origin };
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL(path, origin), { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: response.status, data: await response.json().catch(() => ({})) };
  }
  function socket(as) {
    const ws = new WebSocket(`${origin.replace('http', 'ws')}/api/rooms/${slug}/ws?as=${as}`, { headers: { Cookie: cookie } });
    const messages = [];
    ws.addEventListener('message', event => messages.push(JSON.parse(event.data)));
    const opened = new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
    const wait = async (match, label) => {
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        const found = messages.find(match);
        if (found) return found;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw new Error(`Timed out waiting for ${label}`);
    };
    return { ws, messages, opened, wait, send: message => ws.send(JSON.stringify(message)) };
  }
  return { request, socket, session: () => request('/api/config') };
}

test('permanent church rooms', async suite => {
  const owner = browser(), stranger = browser(), helper = browser(), phone = browser(), thief = browser();
  for (const each of [owner, stranger, helper, phone, thief]) assert.equal((await each.session()).status, 200);
  const sockets = [];

  await suite.test('rejects bad and reserved link names', async () => {
    assert.equal((await owner.request('/api/churches', { method: 'POST', body: { name: 'X', slug: 'a', pin } })).status, 400);
    assert.equal((await owner.request('/api/churches', { method: 'POST', body: { name: 'X', slug: 'setup', pin } })).status, 400);
    assert.equal((await owner.request('/api/churches', { method: 'POST', body: { name: 'X', slug, pin: '12' } })).status, 400);
    assert.equal((await owner.request(`/api/rooms/${slug}`)).status, 404);
  });

  await suite.test('creates a church once, and the link name cannot be taken twice', async () => {
    const created = await owner.request('/api/churches', { method: 'POST', body: { name: 'Test Church', slug, pin } });
    assert.equal(created.status, 201);
    assert.equal(created.data.role, 'operator');
    assert.equal(created.data.status, 'idle');
    assert.equal(created.data.settings.churchName, 'Test Church');
    assert.equal((await stranger.request('/api/churches', { method: 'POST', body: { name: 'Other', slug, pin: '000000' } })).status, 409);
  });

  await suite.test('anyone can read captions, and nothing private leaks', async () => {
    const view = await stranger.request(`/api/rooms/${slug}`);
    assert.equal(view.status, 200);
    assert.equal(view.data.role, 'viewer');
    const text = JSON.stringify(view.data);
    for (const secret of ['pinHash', 'owners', 'micGrants', 'pair', 'presence']) assert.equal(text.includes(secret), false, `viewer state must not contain ${secret}`);
  });

  await suite.test('a viewer cannot run the service', async () => {
    assert.equal((await stranger.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'start' } })).status, 403);
    assert.equal((await stranger.request(`/api/rooms/${slug}/pair`, { method: 'POST', body: {} })).status, 403);
    assert.equal((await stranger.request(`/api/rooms/${slug}/realtime`, { method: 'POST', body: {} })).status, 403);
    assert.equal((await stranger.request(`/api/rooms/${slug}/settings`, { method: 'PATCH', body: { churchName: 'Hacked' } })).status, 403);
  });

  await suite.test('the PIN lets a second device take control, and a wrong PIN does not', async () => {
    assert.equal((await helper.request(`/api/rooms/${slug}/claim`, { method: 'POST', body: { pin: '111111' } })).status, 403);
    assert.equal((await helper.request(`/api/rooms/${slug}`)).data.role, 'viewer');
    const claimed = await helper.request(`/api/rooms/${slug}/claim`, { method: 'POST', body: { pin } });
    assert.equal(claimed.status, 200);
    assert.equal(claimed.data.role, 'operator');
  });

  await suite.test('a phone pairs with a one-time code and may start the service, nothing more', async () => {
    const pair = await owner.request(`/api/rooms/${slug}/pair`, { method: 'POST', body: {} });
    assert.equal(pair.status, 200);
    assert.match(pair.data.code, /^[A-Z0-9]{10}$/);
    assert.equal((await thief.request(`/api/rooms/${slug}/redeem`, { method: 'POST', body: { code: 'WRONGCODE1' } })).status, 403);
    const redeemed = await phone.request(`/api/rooms/${slug}/redeem`, { method: 'POST', body: { code: pair.data.code } });
    assert.equal(redeemed.status, 200);
    assert.equal(redeemed.data.role, 'microphone');
    assert.equal((await thief.request(`/api/rooms/${slug}/redeem`, { method: 'POST', body: { code: pair.data.code } })).status, 403, 'a code works once');
    assert.equal((await phone.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'blank' } })).status, 403);
    assert.equal((await phone.request(`/api/rooms/${slug}/settings`, { method: 'PATCH', body: { churchName: 'Phone' } })).status, 403);
    const started = await phone.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'start' } });
    assert.equal(started.status, 200);
    assert.equal(started.data.status, 'live');
  });

  await suite.test('live words reach every screen, and only the new words travel', async () => {
    const mic = phone.socket('mic'), screen = stranger.socket('screen'), desk = owner.socket('operator');
    sockets.push(mic, screen, desk);
    await Promise.all([mic.opened, screen.opened, desk.opened]);
    const first = await screen.wait(message => message.type === 'state', 'first state');
    assert.equal(first.state.role, 'viewer');
    const presence = await desk.wait(message => message.type === 'presence' && message.presence.screens === 1, 'big screen presence');
    assert.equal(presence.presence.phones, 1);

    mic.send({ type: 'live', translation: 'No tenemos', source: 'We do not' });
    const live = await screen.wait(message => message.type === 'live' && message.live.translation === 'No tenemos', 'live words');
    assert.deepEqual(Object.keys(live).sort(), ['live', 'type'], 'a live update carries the line and nothing else');

    // Lines under 28 characters are never sent for a scripture label, so this suite makes no OpenAI calls.
    mic.send({ type: 'commit', id: 'line-1', translation: 'No caminamos solos.', source: 'We do not walk alone.' });
    const segment = await screen.wait(message => message.type === 'segment', 'finished line');
    assert.equal(segment.segment.translation, 'No caminamos solos.');
    assert.equal(segment.segment.kind, 'speech');
    mic.send({ type: 'commit', id: 'line-1', translation: 'Repeated', source: '' });
    mic.send({ type: 'commit', id: 'line-2', translation: 'Dios está aquí.', source: '' });
    await screen.wait(message => message.type === 'segment' && message.segment.id === 'line-2', 'second line');
    assert.equal(screen.messages.filter(message => message.type === 'segment').length, 2, 'a re-sent line is not shown twice');

    screen.send({ type: 'live', translation: 'From a viewer', source: '' });
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(desk.messages.some(message => message.type === 'live' && message.live.translation === 'From a viewer'), false, 'viewers cannot write captions');
  });

  await suite.test('only the current microphone writes captions, and a line cut off by Pause still lands', async () => {
    const [mic, screen, desk] = sockets;
    mic.send({ type: 'mic', clientId: 'phone-1', state: 'live', name: 'Phone', level: 0.4 });
    await desk.wait(message => message.type === 'presence' && message.presence.mic.state === 'live', 'microphone live');
    desk.send({ type: 'commit', clientId: 'laptop-9', id: 'line-x', translation: 'From the wrong device', source: '' });
    mic.send({ type: 'commit', clientId: 'phone-1', id: 'line-3', translation: 'Amén.', source: 'Amen.' });
    await screen.wait(message => message.type === 'segment' && message.segment.id === 'line-3', 'line from the real microphone');
    assert.equal(screen.messages.some(message => message.type === 'segment' && message.segment.id === 'line-x'), false);
    mic.send({ type: 'commit', clientId: 'phone-1', id: 'line-s', translation: 'Sample from a phone', source: '', sample: true });
    assert.equal((await owner.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'pause' } })).data.status, 'paused');
    mic.send({ type: 'commit', clientId: 'phone-1', id: 'line-4', translation: 'Gracias.', source: 'Thank you.' });
    await screen.wait(message => message.type === 'segment' && message.segment.id === 'line-4', 'line that was mid-sentence at Pause');
    assert.equal(screen.messages.some(message => message.type === 'segment' && message.segment.id === 'line-s'), false, 'only the operator may play the sample');
    assert.equal((await owner.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'resume' } })).data.status, 'live');
  });

  await suite.test('the look of the big screen is saved, checked, and sent to every screen', async () => {
    const save = body => owner.request(`/api/rooms/${slug}/settings`, { method: 'PATCH', body });
    assert.equal((await owner.request(`/api/rooms/${slug}`)).data.settings.showOriginal, false, 'the second line starts off');
    assert.equal((await save({ color: 'wine' })).data.settings.color, 'wine');
    assert.equal((await save({ color: '#5b1230' })).status, 200);
    for (const color of ['red;}body{', 'toString', 7]) assert.equal((await save({ color })).status, 400);
    assert.equal((await save({ showVerses: 'yes' })).status, 400);
    const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    assert.ok((await save({ picture })).data.settings.pictureVersion > 0);
    const shown = await fetch(new URL(`/api/rooms/${slug}/picture`, origin));
    assert.equal(shown.headers.get('content-type'), 'image/png');
    assert.equal((await save({ picture: 'data:text/html;base64,PGI+' })).status, 400);
    assert.equal((await save({ picture: null })).data.settings.pictureVersion, 0);
    assert.equal((await fetch(new URL(`/api/rooms/${slug}/picture`, origin))).status, 404);
  });

  await suite.test('a name the translator gets wrong is fixed on the way to the screen', async () => {
    const [mic, screen] = sockets;
    assert.equal((await owner.request(`/api/rooms/${slug}/settings`, { method: 'PATCH', body: { words: [{ heard: 'pastor Mica', shown: 'pastor Micah' }] } })).data.settings.words.length, 1);
    mic.send({ type: 'live', clientId: 'phone-1', translation: 'Aquí está el pastor Mica', source: '' });
    await screen.wait(message => message.type === 'live' && message.live.translation === 'Aquí está el pastor Micah', 'corrected live words');
    assert.equal((await stranger.request(`/api/rooms/${slug}`)).data.settings.words.length, 0, 'the list itself stays with the people running the service');
  });

  await suite.test('an announced verse comes up from the real Bible text', async () => {
    const [mic, screen] = sockets;
    mic.send({ type: 'commit', clientId: 'phone-1', id: 'verse-1', translation: 'Vamos a Juan 3:16.', source: 'Turn to John 3:16.' });
    const tag = await screen.wait(message => message.type === 'tag' && message.id === 'verse-1', 'the verse');
    assert.equal(tag.verse.label, 'Juan 3:16');
    assert.match(tag.verse.text, /^Porque de tal manera amó Dios al mundo/);
    mic.send({ type: 'commit', clientId: 'phone-1', id: 'verse-2', translation: 'Vamos a Juan 3:99.', source: '' });
    mic.send({ type: 'commit', clientId: 'phone-1', id: 'verse-3', translation: 'Nos vemos a las 10:30.', source: '' });
    await screen.wait(message => message.type === 'segment' && message.segment.id === 'verse-3', 'the line after');
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal(screen.messages.filter(message => message.type === 'tag').length, 1, 'no verse for one that does not exist, or for a clock time');
    await owner.request(`/api/rooms/${slug}/settings`, { method: 'PATCH', body: { showVerses: false } });
    mic.send({ type: 'commit', clientId: 'phone-1', id: 'verse-4', translation: 'Vamos a Juan 3:16.', source: '' });
    await screen.wait(message => message.type === 'segment' && message.segment.id === 'verse-4', 'the line with verses off');
    await new Promise(resolve => setTimeout(resolve, 400));
    assert.equal(screen.messages.filter(message => message.type === 'tag').length, 1, 'verses can be turned off');
  });

  await suite.test('a microphone that drops shows as reconnecting, and the service stays live', async () => {
    const [mic, , desk] = sockets;
    mic.ws.close();
    await desk.wait(message => message.type === 'presence' && message.presence.mic.state === 'reconnecting', 'microphone reconnecting');
    assert.equal((await owner.request(`/api/rooms/${slug}`)).data.status, 'live');
  });

  await suite.test('swapping languages does not pause, and a new service starts clean', async () => {
    const swapped = await owner.request(`/api/rooms/${slug}/settings`, { method: 'PATCH', body: { sourceLanguage: 'es' } });
    assert.equal(swapped.status, 200);
    assert.equal(swapped.data.targetLanguage, 'en');
    assert.equal(swapped.data.status, 'live');
    assert.equal(swapped.data.segments.length, 8);
    assert.equal((await owner.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'pause' } })).data.status, 'paused');
    assert.equal((await owner.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'resume' } })).data.segments.length, 8, 'resume keeps the captions');
    assert.equal((await owner.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'stop' } })).data.status, 'ended');
    const again = await owner.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'start' } });
    assert.equal(again.data.segments.length, 0);
    await owner.request(`/api/rooms/${slug}/control`, { method: 'POST', body: { action: 'stop' } });
  });

  await suite.test('a new PIN signs out every other device', async () => {
    assert.equal((await helper.request(`/api/rooms/${slug}`)).data.role, 'operator');
    assert.equal((await phone.request(`/api/rooms/${slug}`)).data.role, 'microphone');
    assert.equal((await owner.request(`/api/rooms/${slug}/settings`, { method: 'PATCH', body: { pin: '774411' } })).status, 200);
    assert.equal((await owner.request(`/api/rooms/${slug}`)).data.role, 'operator');
    assert.equal((await helper.request(`/api/rooms/${slug}`)).data.role, 'viewer');
    assert.equal((await phone.request(`/api/rooms/${slug}`)).data.role, 'viewer');
    assert.equal((await helper.request(`/api/rooms/${slug}/claim`, { method: 'POST', body: { pin } })).status, 403, 'the old PIN no longer works');
    assert.equal((await helper.request(`/api/rooms/${slug}/claim`, { method: 'POST', body: { pin: '774411' } })).data.role, 'operator');
  });

  await suite.test('wrong PINs lock PIN entry for that network', async () => {
    let last;
    for (let i = 0; i < 9; i++) last = await thief.request(`/api/rooms/${slug}/claim`, { method: 'POST', body: { pin: '000000' } });
    assert.equal(last.status, 429);
    assert.equal((await owner.request(`/api/rooms/${slug}`)).data.role, 'operator', 'a device already signed in is not affected');
  });

  for (const each of sockets) try { each.ws.close(); } catch { /* Already closed. */ }
});

/** Needs a Worker with a tiny limit: npx wrangler dev --port 8792 --persist-to .wrangler/quiet-state --var QUIET_MINUTES:0.1, then GATHER_QUIET_TEST=1.
 * The two checks use a church each, so they run at the same time. */
test('a forgotten service', { skip: !process.env.GATHER_QUIET_TEST, concurrency: true }, async suite => {
  async function church() {
    const owner = browser(), room = `quiet-${Math.random().toString(36).slice(2, 10)}`;
    await owner.session();
    assert.equal((await owner.request('/api/churches', { method: 'POST', body: { name: 'Quiet Church', slug: room, pin } })).status, 201);
    const read = async () => (await owner.request(`/api/rooms/${room}`)).data;
    const until = async (match, label) => {
      const deadline = Date.now() + 45_000;
      while (Date.now() < deadline) {
        const data = await read();
        if (match(data)) return data;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw new Error(`Timed out waiting for ${label}`);
    };
    return { read, until, control: action => owner.request(`/api/rooms/${room}/control`, { method: 'POST', body: { action } }) };
  }
  await Promise.all([
    suite.test('warns, listens to Keep going, then ends by itself', async () => {
      const { until, control } = await church();
      assert.equal((await control('start')).data.ending, undefined);
      assert.equal((await until(data => data.ending, 'the warning')).ending.why, 'quiet');
      assert.equal((await control('keep')).data.ending, undefined, 'Keep going takes the warning down');
      const ended = await until(data => data.status === 'ended', 'the end');
      assert.equal(ended.endedBy, 'quiet');
      assert.equal((await control('start')).data.endedBy, undefined);
      await control('stop');
    }),
    suite.test('is never cut short by a pause somebody chose', async () => {
      const { read, control } = await church();
      await control('start');
      await control('pause');
      await new Promise(resolve => setTimeout(resolve, 8_000));
      const paused = await read();
      assert.equal(paused.status, 'paused');
      assert.equal(paused.ending, undefined, 'the clock is not running, although the limit has passed');
      await control('stop');
    }),
  ]);
});
