import { describe, expect, it } from 'vitest';
import { contrast, isColor, themeNames, themeOf, type Theme } from '../shared/theme';

/** Projectors in lit rooms wash color out, so these are stricter than the 4.5 the web asks for. */
function readable(theme: Theme) {
  expect(contrast(theme.ink, theme.bg)).toBeGreaterThanOrEqual(8);
  expect(contrast(theme.past, theme.bg)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(theme.verseInk, theme.verseBg)).toBeGreaterThanOrEqual(7);
  // The welcome sits on top of the two circles.
  for (const disc of theme.discs) {
    expect(contrast(theme.ink, disc)).toBeGreaterThanOrEqual(6);
    expect(contrast(theme.accent, disc)).toBeGreaterThanOrEqual(4);
  }
}
describe('church colors', () => {
  it.each(themeNames)('%s is easy to read across a room', name => readable(themeOf(name)));
  it.each(['#ffffff', '#ffe600', '#ff0000', '#00ff88', '#3b82f6', '#808080', '#000000', '#f7c6d9'])('a church color of %s is darkened until it is easy to read', color => readable(themeOf(color)));
  it('leaves a color that already works alone', () => expect(themeOf('#4a1030').bg).toBe('#4a1030'));
  it('accepts only colors it knows how to draw', () => {
    expect(isColor('wine')).toBe(true); expect(isColor('#5b1230')).toBe(true);
    for (const bad of ['', 'toString', 'red;}', '#fff', '#5B1230', 5, null]) expect(isColor(bad)).toBe(false);
  });
});
