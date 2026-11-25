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
- [ ] Micah approves previews, then deploy
- [ ] Set the SETUP_CODE secret so strangers cannot create churches on the OpenAI account
- [ ] Create the church on the live site (name, link name, PIN) and bookmark /<link>/screen on the projector computer
- [ ] Two-hour run with real audio (not done: the live test ran about two minutes)
- [ ] Rehearsal in the sanctuary with the real microphone, projector and Wi-Fi
- [ ] Bilingual reader checks the Spanish interface text and a stretch of captions

## After Sunday
- [ ] Each reader picks their own language (one OpenAI session per output language)
- [ ] Detect the spoken language automatically
- [ ] Check scripture against a real Bible text before labeling it
- [ ] Written recap and transcript after the service
