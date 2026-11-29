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
- [ ] Check scripture against a real Bible text before labeling it
- [ ] Written recap and transcript after the service
