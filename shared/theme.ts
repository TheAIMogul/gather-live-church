/** Big-screen colors. Every pair here is checked for contrast in tests/theme.test.ts, because projectors wash color out. */
export interface Theme {
  bg: string;
  /** The line being spoken. */
  ink: string;
  /** Lines already spoken. Quieter, still readable from the back row. */
  past: string;
  /** The second language on the welcome screen. */
  accent: string;
  verseBg: string;
  verseInk: string;
  /** The two circles behind the welcome, and the place where they meet: two languages, one room. */
  discs: [string, string, string];
}
type Rgb = [number, number, number];

const parse = (hex: string): Rgb => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const print = (rgb: Rgb) => '#' + rgb.map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
export const mix = (a: string, b: string, share: number) => { const x = parse(a), y = parse(b); return print(x.map((value, i) => value * share + y[i] * (1 - share)) as Rgb); };
function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map(value => { const part = value / 255; return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const make = (bg: string, ink: string, accent: string, verseBg: string, verseInk: string): Theme => ({ bg, ink, past: mix(ink, bg, 0.66), accent, verseBg, verseInk, discs: [mix(ink, bg, 0.07), mix(accent, bg, 0.15), mix(accent, mix(ink, bg, 0.09), 0.10)] });
export const themes = {
  night: make('#0a100d', '#f3f5f0', '#6fdca9', '#cdeedb', '#0a2418'),
  wine: make('#5b1230', '#fff6e6', '#ffc83d', '#f2b632', '#2a1203'),
  royal: make('#16246b', '#f2f5ff', '#ffd24a', '#ffd24a', '#0f1847'),
  forest: make('#0f3d2e', '#f5f7ea', '#f5c451', '#f1dfa6', '#0c2c21'),
  lake: make('#0b4654', '#effbfb', '#ffb59a', '#bfe9ea', '#06303a'),
  violet: make('#3b1d63', '#f9f3ff', '#ffb3cf', '#e9d6ff', '#261043'),
  clay: make('#6e2a12', '#fff3e8', '#ffcf8f', '#ffd9b0', '#3d1505'),
  black: make('#000000', '#ffffff', '#ffd84d', '#ffffff', '#000000'),
} satisfies Record<string, Theme>;
export type ThemeName = keyof typeof themes;
export const themeNames = Object.keys(themes) as ThemeName[];

const HEX = /^#[0-9a-f]{6}$/;
export const isColor = (value: unknown): value is string => typeof value === 'string' && (Object.hasOwn(themes, value) || HEX.test(value));

/** A church's own color, darkened as little as possible until white text on it is easy to read across a room. */
export function themeOf(color: string): Theme {
  if (Object.hasOwn(themes, color)) return themes[color as ThemeName];
  if (!HEX.test(color)) return themes.night;
  let bg = color;
  for (let share = 1; share > 0 && contrast('#ffffff', bg) < 9.5; share -= 0.02) bg = mix(color, '#000000', share);
  return make(bg, '#ffffff', '#ffd24a', '#ffd24a', '#241a02');
}
