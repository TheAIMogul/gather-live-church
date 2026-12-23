# Gather: one projector screen (started 2026-12-22)

Why: the whole room reads one projector. Nobody in the pews needs a phone. Review: reports/project-review/index.html.

## Plan
- [x] Big screen: words never move or shrink, new words at full brightness, no QR code, original-language line off by default
- [x] /<link> opens the projector screen (the old /<link>/screen still works); the phone read-along page is removed
- [x] Start screen: "Sound board or AUX" as a third choice, with clean-up off and its own remembered input
- [x] A forgotten service ends by itself: warning after 30 minutes without a word, ends at 40; asks at 4 hours. Paused or muted never counts as quiet
- [x] Caption strip: floats over slides on the same computer, plus /<link>/strip for OBS and similar
- [x] Church colors and a welcome picture
- [x] Scripture moment: checked against the Reina-Valera 1909 before it shows, held on screen, captions keep going under it
- [x] Names and church words: a list of corrections (OpenAI's translator has no word-list setting; checked in its docs 2026-12-22)
- [x] Unit tests, server tests, browser walk-through, every screen looked at
- [x] Micah tried it locally with his own voice and approved it
- [x] Deployed to church.micahberkley.com on 2026-12-22 (version b7f07bdd; roll back to 75a8707e). Pages, translation connection and Bible files checked live; no sermon has been run on the live site yet.
- [x] Link name no longer cut off on a phone, and long addresses wrap in Church setup. Deployed 2026-12-22 (version 498c8424; roll back to b7f07bdd)
- [x] Committed on the branch one-screen. reports/ stays out of git: it is 41 MB and the GitHub repo is public

## Found while testing
- [x] A paired phone could stay on "Reconnecting" while captions were flowing, when its replaced connection closed late. Fixed in src/room.ts, and the server now answers a close right away (worker/room.ts). scripts/screens.mjs --live forces this case.

## Not tested
- [ ] A real AUX cable from the sound board
- [ ] The church's projector, and a whole service in the room
- [ ] The floating captions and /<link>/strip inside OBS or ProPresenter

# Gather: Sunday upgrade

Plan and mockups: reports/upgrade-plan/index.html. Branch: sunday-upgrade.

## Done
- [x] Live translated words on screen as they arrive (uses OpenAI's output transcript stream)
- [x] Automatic reconnect, no auto-pause, wake lock, planned session hand-over every 25 minutes
- [x] One permanent room per church: /<link>, /<link>/screen, /<link>/mic
- [x] Church PIN for control from any device; one-time code to pair a phone as the microphone
- [x] Only new words sent per caption; logo served as a cached image; 2000-connection limit
- [x] Noise setting chosen by where the microphone is
- [x] Logging on; ready checks on the Start screen (microphone, big screen, translation)
- [x] New screens: first visit, Start, phone pairing, Live, big screen, phone microphone, read-along, Church setup
- [x] English and Español interface
- [x] Unit tests, server integration test, browser walk-through, live test with recorded audio

## Before Sunday
- [x] Deployed to church.micahberkley.com on 2026-11-25 (version 168fb43f; previous was 62919411)
- [x] Caption-spacing fix deployed on 2026-11-27 (version 75a8707e; roll back to 168fb43f). Live walk-through passed afterward.
- [x] SETUP_CODE secret set (the code is in .setup-code.txt, not in git)
- [x] Full walk-through and live translation test passed against the live site
- [ ] Create the church on the live site (name, link name, PIN) and bookmark /<link>/screen on the projector computer
- [ ] Two-hour run with real audio (not done: the live test ran about two minutes)
- [ ] Rehearsal in the sanctuary with the real microphone, projector and Wi-Fi
- [ ] Bilingual reader checks the Spanish interface text and a stretch of captions

## Open
- [x] Words running together in captions ("towalk", "feltthe"): traced to OpenAI's stream, which drops the space when it resumes after a pause. The app now restores it after a pause of 0.8 seconds or more. Deployed 2026-11-27.
- [ ] Two glued cases are not caught: one with a 0.57-second pause, and one with no pause ("Concompasión"). Real word-pieces arrive up to 0.6 seconds apart, so timing cannot tell these apart.
- [ ] Planned hand-over to a fresh session (every 25 minutes) loses or repeats a few words when the speaker does not pause for 15 seconds. Seen in traces.
- [ ] Two throwaway churches made by the deploy tests exist on the live site (link names start with deploy-check-). There is no delete yet.

## After Sunday
- [ ] Each reader picks their own language (one OpenAI session per output language)
- [ ] Detect the spoken language automatically
- [x] Check scripture against a real Bible text before labeling it (deployed 2026-12-22)
- [ ] Written recap and transcript after the service
