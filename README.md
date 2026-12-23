# Gather

Live captions for a church service, in English and Español. Pick the language, pick the microphone, press Start.

Gather sends a computer or phone microphone to OpenAI's realtime translation, and shows the translated words on the projector the whole room shares, as they are spoken. Nobody in the pews needs a phone. It runs on Cloudflare Workers with no other servers.

Current deployment: [church.micahberkley.com](https://church.micahberkley.com)

## How a Sunday goes

1. **Once:** open Gather, name your church, choose a link name and a 6-digit PIN.
2. **Once:** open `your-site/your-link` on the projector computer and bookmark it.
3. **Every Sunday:** open Gather, choose the microphone, check the three green dots, press **Start preaching**.

There are three ways in for the sound:

- **This computer:** its own microphone.
- **Sound board or AUX:** a cable from the sound board into the computer. Gather leaves that sound as it is, because the board has already cleaned it.
- **My phone:** scan the code and set the phone on the pulpit. A phone can also take a cable from the board.

The addresses never change:

| Address | Who it is for |
| --- | --- |
| `/` | The person running the service |
| `/grace` | The projector or TV the congregation reads (`/grace/screen` still works) |
| `/grace/strip` | Captions only, along the bottom, for a program such as OBS |
| `/grace/mic` | A phone paired as the microphone (opened by scanning the code) |

## What it does

- Translated words appear as they are spoken, not a sentence at a time. A word never moves sideways or changes size once it is on the screen.
- A dropped connection, a sleeping phone or an unplugged microphone leads to "Reconnecting" and back to "Live" by itself. The service is never paused automatically; screens hold the last line.
- A forgotten service ends by itself. After 30 minutes without a word it warns, and at 40 it ends. After 4 hours it asks, and ends 15 minutes later. A paused or muted service never counts as quiet.
- One projector shared with lyrics or PowerPoint: **Float captions over slides** opens a small caption window that stays on top. It needs Chrome or Edge.
- Church setup has the logo, a church color, a welcome picture and the text size. A color is darkened until the words are easy to read on it.
- **Names and church words** fixes a name the translation keeps getting wrong.
- The phone's screen is kept awake while it is the microphone.
- Languages can be swapped mid-service without pausing.
- When a Bible verse is quoted or announced, its text comes up from the Reina-Valera 1909, and the captions keep going below it. A quoted verse is shown only when the caption matches that Bible text.
- The whole interface is available in English and Español.
- A built-in sample sermon checks the projector before a service without using a microphone or OpenAI.

## Architecture

React and Vite, served as Workers Static Assets. One SQLite-backed Durable Object per church holds its settings, the last 100 caption lines and the live connections.

The microphone device opens a WebRTC session to OpenAI using a short-lived credential minted by the Worker. Translated text arrives on the session's data channel (`session.output_transcript.delta`), is split into caption lines in the browser (`src/segmenter.ts`), and is sent to the Durable Object over a WebSocket. The Durable Object relays only the new words to every screen. A second model names scripture in the background and never changes or delays the words. The Durable Object then checks the caption against the Bible text in `public/bible` before a quoted verse is shown (`worker/bible.ts`, `shared/scripture.ts`). `node scripts/build-bible.mjs` rebuilds those files from the public-domain text at eBible.org.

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
node scripts/screens.mjs --live                       # also translates two recorded sermons through OpenAI, for about a minute
```

`scripts/screens.mjs --live` cuts the audio connection mid-sermon, swaps languages mid-service and forces three session hand-overs, and fails if captions stop.

The automatic end has its own test. Start a second Worker with `--var QUIET_MINUTES:0.1 --persist-to .wrangler/quiet-state`, then run `tests/rooms.integration.mjs` against it with `GATHER_QUIET_TEST=1`.

For a rehearsal, add `?rollover=20` to the address of the microphone device to make the 25-minute hand-over happen every 20 seconds.

## Privacy and access

- Gather does not store audio. Audio goes to OpenAI for processing; OpenAI's API data policies apply.
- Caption text is kept for the latest 100 lines and removed 24 hours after the last caption. The church, its link and its settings stay.
- Captions are public to anyone with the church link, the same as the projector.
- Running a service needs the church PIN on that device. Eight wrong PINs lock PIN entry for 15 minutes.
- A phone becomes the microphone with a one-time code that expires in ten minutes. The grant lasts 12 hours.

## Limits to know about

- The original-language line under the captions is matched to the translation by sentence, not word by word, and can lag or drift during fast, unbroken speech.
- Translation quality depends on the audio. A feed from the sound board is better than a phone on the pulpit.
- Not every quoted verse is caught. In tests written for this, about 1 in 6 was missed, and a missed verse simply stays a normal caption. "John 3:16" and "John chapter three, verse sixteen" are recognized; "John three sixteen" written out in words is not.
- About a dozen chapters of the 1909 text were renumbered to match modern Bibles, with no second copy to compare against.
- Verses come up in Spanish only, from the 1909 text, which may differ from the Bible your church reads.
- The floating captions and `/grace/strip` have not been tried inside OBS or ProPresenter.
- This is assistive captioning, not a human interpreter. Rehearse with the real microphone, projector and Wi-Fi, and have a bilingual reader check the result.

MIT licensed. See [CONTRIBUTING.md](CONTRIBUTING.md) and [LICENSE](LICENSE).
