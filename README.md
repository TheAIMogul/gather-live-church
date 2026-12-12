# Gather

Live captions for a church service, in English and Español. Pick the language, pick the microphone, press Start.

Gather sends a computer or phone microphone to OpenAI's realtime translation, shows the translated words on a projector as they are spoken, and lets anyone in the room read along on their own phone. It runs on Cloudflare Workers with no other servers.

Current deployment: [church.micahberkley.com](https://church.micahberkley.com)

## How a Sunday goes

1. **Once:** open Gather, name your church, choose a link name and a 6-digit PIN.
2. **Once:** open `your-site/your-link/screen` on the projector computer and bookmark it.
3. **Every Sunday:** open Gather, check the three green dots, press **Start preaching**. To use a phone as the microphone, choose **My phone** and scan the code.

The four addresses never change:

| Address | Who it is for |
| --- | --- |
| `/` | The person running the service |
| `/grace` | Anyone in the room, reading along on a phone |
| `/grace/screen` | The projector or TV |
| `/grace/mic` | A phone paired as the microphone (opened by scanning the code) |

## What it does

- Translated words appear as they are spoken, not a sentence at a time.
- A dropped connection, a sleeping phone or an unplugged microphone leads to "Reconnecting" and back to "Live" by itself. The service is never paused automatically; screens hold the last line.
- The phone's screen is kept awake while it is the microphone.
- Languages can be swapped mid-service without pausing.
- Scripture is labeled with its reference a moment after the line appears. The label is a model's recognition, not a check against a Bible text.
- The whole interface is available in English and Español.
- A built-in sample sermon checks the projector before a service without using a microphone or OpenAI.

## Architecture

React and Vite, served as Workers Static Assets. One SQLite-backed Durable Object per church holds its settings, the last 100 caption lines and the live connections.

The microphone device opens a WebRTC session to OpenAI using a short-lived credential minted by the Worker. Translated text arrives on the session's data channel (`session.output_transcript.delta`), is split into caption lines in the browser (`src/segmenter.ts`), and is sent to the Durable Object over a WebSocket. The Durable Object relays only the new words to every screen. A second model labels scripture in the background and never changes or delays the words.

`src/microphone.ts` owns reliability: reconnect with backoff, wake lock, recovery when the page returns to the front, and a planned hand-over to a fresh OpenAI session every 25 minutes, because OpenAI does not document a session time limit.

| Purpose | Default model | Override |
| --- | --- | --- |
| Live translation | `gpt-realtime-translate` | `OPENAI_REALTIME_MODEL` |
| Original-language transcript | `gpt-realtime-whisper` | `OPENAI_TRANSCRIPTION_MODEL` |
| Scripture labels | `gpt-6-luna` | `OPENAI_TEXT_MODEL` |

## Local development

Node.js 22 or later.

```sh
npm ci
cp .dev.vars.example .dev.vars   # then fill in OPENAI_API_KEY
npm run build
npx wrangler dev --port 8791
```

Open `http://localhost:8791`. For hot reload, also run `npm run dev`; Vite proxies `/api` to the Worker (set the proxy port in `vite.config.ts` if you change it).

## Deploying

```sh
npx wrangler login
npm run build
npx wrangler deploy
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put SETUP_CODE   # recommended, see below
```

**Set `SETUP_CODE` on any public deployment.** Without it, anyone who finds the site can create a church and translate audio on your OpenAI account. With it, creating a church requires the code; running an existing church still needs only its PIN.

Worker logs are on (`observability` in `wrangler.jsonc`). Each church logs service starts and stops, microphone state changes, reconnect reasons and OpenAI errors.

## Checks

```sh
npm run typecheck
npm test -- --maxWorkers=2
node --test-force-exit tests/rooms.integration.mjs   # needs the Worker running; no OpenAI use
node scripts/screens.mjs                              # every screen in a real browser; no OpenAI use
node scripts/screens.mjs --live                       # also translates recorded audio through OpenAI (about two minutes of use)
```

`scripts/screens.mjs --live` cuts the audio connection mid-sermon, swaps languages mid-service and forces three session hand-overs, and fails if captions stop.

For a rehearsal, add `?rollover=20` to the address of the microphone device to make the 25-minute hand-over happen every 20 seconds.

## Privacy and access

- Gather does not store audio. Audio goes to OpenAI for processing; OpenAI's API data policies apply.
- Caption text is kept for the latest 100 lines and removed 24 hours after the last caption. The church, its link and its settings stay.
- Captions are public to anyone with the church link, the same as the projector.
- Running a service needs the church PIN on that device. Eight wrong PINs lock PIN entry for 15 minutes.
- A phone becomes the microphone with a one-time code that expires in ten minutes. The grant lasts 12 hours.

## Limits to know about

- The original-language line under the captions is matched to the translation by sentence, not word by word, and can lag or drift during fast, unbroken speech.
- Translation quality depends on the audio. A feed from the sound board is better than a phone on the pulpit. Set **Where is the microphone?** in Church setup to match.
- This is assistive captioning, not a human interpreter. Rehearse with the real microphone, projector and Wi-Fi, and have a bilingual reader check the result.

MIT licensed. See [CONTRIBUTING.md](CONTRIBUTING.md) and [LICENSE](LICENSE).
