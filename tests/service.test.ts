import { describe, expect, it } from 'vitest';
import { defaultLimits, endingOf, limitsFrom } from '../shared/ending';
import { cleanWords, correct } from '../shared/words';
import { paragraphsOf } from '../src/captions';
import type { Segment } from '../shared/types';

const MINUTE = 60_000;
describe('a service nobody ended', () => {
  const start = 1_000_000, service = { lastWordsAt: start, askAt: start + defaultLimits.longMs };
  it('is left alone through a long song', () => expect(endingOf(start + 29 * MINUTE, service, defaultLimits)).toBeUndefined());
  it('is warned about after 30 quiet minutes and ends at 40', () => expect(endingOf(start + 30 * MINUTE, service, defaultLimits)).toEqual({ at: start + 40 * MINUTE, why: 'quiet' }));
  it('goes on as soon as someone speaks', () => expect(endingOf(start + 31 * MINUTE, { ...service, lastWordsAt: start + 30.5 * MINUTE }, defaultLimits)).toBeUndefined());
  it('is asked about after four hours even if people are still talking', () => {
    const now = start + 240 * MINUTE;
    expect(endingOf(now, { ...service, lastWordsAt: now }, defaultLimits)).toEqual({ at: now + 15 * MINUTE, why: 'long' });
  });
  it('ignores a time limit that makes no sense', () => { expect(limitsFrom({ QUIET_MINUTES: 'soon', LONG_MINUTES: '-3' })).toEqual(defaultLimits); });
});

describe('names and church words', () => {
  const words = [{ heard: 'Pastor Mica', shown: 'Pastor Micah' }, { heard: 'gracia', shown: 'Gracia' }];
  it('fixes a name whatever its capitals', () => expect(correct('Con ustedes, pastor mica.', words)).toBe('Con ustedes, Pastor Micah.'));
  it('never touches part of a longer word', () => expect(correct('desgracia y gracias', words)).toBe('desgracia y gracias'));
  it('treats symbols as plain text', () => expect(correct('C.O.G. y COGS', [{ heard: 'C.O.G.', shown: 'Iglesia $&' }])).toBe('Iglesia $& y COGS'));
  it('keeps complete pairs only', () => expect(cleanWords([{ heard: ' a  b ', shown: 'c' }, { heard: 'x', shown: '' }, null])).toEqual([{ heard: 'a b', shown: 'c' }]));
  it('refuses anything that is not a list, or a list that is too long', () => { expect(cleanWords('x')).toBeUndefined(); expect(cleanWords(Array(61).fill({ heard: 'a', shown: 'b' }))).toBeUndefined(); });
});

describe('caption paragraphs', () => {
  const line = (id: string, translation: string): Segment => ({ id, translation, source: '', kind: 'speech', reference: null, timestamp: 0 });
  const none = { translation: '', source: '' };
  it('starts a new paragraph only after a finished sentence', () => {
    expect(paragraphsOf([line('a', 'Dios es bueno.'), line('b', 'Y cuando caminamos'), line('c', 'por el valle.')], none).map(p => p.text)).toEqual(['Dios es bueno.', 'Y cuando caminamos por el valle.']);
  });
  it('keeps the same paragraph when the live words become a finished line, so nothing on screen moves', () => {
    const before = paragraphsOf([line('a', 'Dios es bueno.')], { translation: 'Siempre está.', source: '' });
    const after = paragraphsOf([line('a', 'Dios es bueno.'), line('b', 'Siempre está.')], none);
    expect(after).toEqual(before);
  });
  it('carries the live words on from an unfinished line', () => {
    const [only] = paragraphsOf([line('a', 'Y cuando caminamos')], { translation: 'por el', source: '' });
    expect(only).toEqual({ key: 'after-start', text: 'Y cuando caminamos por el' });
  });
});
